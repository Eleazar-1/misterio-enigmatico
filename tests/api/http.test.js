import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createHttp } from '../../src/api/http.js';
import { KEY, mockFetch, reply, URL } from './mocks.js';

const make = (...responses) => {
  const fetchImpl = mockFetch(...responses);
  return { fetchImpl, http: createHttp({ url: URL, anonKey: KEY, fetchImpl }) };
};
const tokens = () => ({ getToken: vi.fn(async () => 'viejo'), refresh: vi.fn(async () => 'nuevo') });

afterEach(() => vi.unstubAllGlobals());

describe('peticiones', () => {
  it('GET sin sesión: usa la clave anon y no envía cuerpo', async () => {
    const { http, fetchImpl } = make(reply([1]));
    expect(await http.request('/rest/v1/x')).toEqual([1]);
    expect(fetchImpl).toHaveBeenCalledWith(`${URL}/rest/v1/x`, {
      method: 'GET', headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, body: undefined,
    });
  });

  it('POST con sesión: token del usuario, JSON y cabeceras extra', async () => {
    const { http, fetchImpl } = make(reply(null, 204));
    http.useTokens(tokens());
    expect(await http.request('/x', { method: 'POST', body: { a: 1 }, headers: { Prefer: 'p' } })).toBeNull();
    const [, options] = fetchImpl.mock.calls[0];
    expect(options.headers).toEqual({
      apikey: KEY, Authorization: 'Bearer viejo', 'Content-Type': 'application/json', Prefer: 'p',
    });
    expect(options.body).toBe('{"a":1}');
  });

  it('raw usa el token que se le pasa', async () => {
    const { http, fetchImpl } = make(reply({}), reply({}));
    await http.raw('/x', {}, 'tok');
    await http.raw('/x');
    expect(fetchImpl.mock.calls.map(([, o]) => o.headers.Authorization)).toEqual(['Bearer tok', `Bearer ${KEY}`]);
  });

  it('por defecto usa el fetch global', async () => {
    const global = mockFetch(reply({ ok: 1 }));
    vi.stubGlobal('fetch', global);
    expect(await createHttp({ url: URL, anonKey: KEY }).raw('/x')).toEqual({ ok: 1 });
  });
});

describe('errores', () => {
  it.each([
    [{ message: 'room_full' }, 400, 'room_full'],
    [{ error_code: 'invalid_credentials', msg: 'Invalid' }, 400, 'invalid_credentials'],
    [{ msg: 'mal' }, 422, 'mal'],
    [{ error_description: 'desc' }, 400, 'desc'],
    [{ error: 'err' }, 400, 'err'],
    [{}, 404, 'http_404'],
    [null, 500, 'http_500'],
    ['<html>Bad gateway</html>', 502, '<html>Bad gateway</html>'],
  ])('%j (%i) → %s', async (body, status, code) => {
    const { http } = make(reply(body, status));
    const error = await http.request('/x').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code, status });
  });

  it('fallo de red → network_error con estado 0', async () => {
    const { http } = make(new TypeError('Failed to fetch'));
    await expect(http.request('/x')).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });
});

describe('renovación automática en un 401', () => {
  it('renueva el token y repite la petición una vez', async () => {
    const { http, fetchImpl } = make(reply({ message: 'JWT expired' }, 401), reply('"bien"'));
    http.useTokens(tokens());
    expect(await http.request('/x')).toBe('bien');
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBe('Bearer nuevo');
  });

  it('no insiste si el segundo intento también falla', async () => {
    const { http, fetchImpl } = make(reply({}, 401), reply({}, 401));
    const provider = tokens();
    http.useTokens(provider);
    await expect(http.request('/x')).rejects.toMatchObject({ status: 401 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(provider.refresh).toHaveBeenCalledTimes(1);
  });

  it('no renueva sin sesión ni con otros errores', async () => {
    const { http } = make(reply({}, 401), reply({}, 403));
    await expect(http.request('/x')).rejects.toMatchObject({ status: 401 });
    const provider = tokens();
    http.useTokens(provider);
    await expect(http.request('/x')).rejects.toMatchObject({ status: 403 });
    expect(provider.refresh).not.toHaveBeenCalled();
  });
});
