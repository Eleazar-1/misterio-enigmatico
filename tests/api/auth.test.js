import { describe, expect, it, vi } from 'vitest';
import { createHttp } from '../../src/api/http.js';
import { createAuth, STORAGE_KEY } from '../../src/api/auth.js';
import { KEY, mockFetch, mockStorage, reply, URL } from './mocks.js';

const NOW = 1_000_000;
const tokenResponse = (n = 1) => ({
  access_token: `acceso${n}`, refresh_token: `refresco${n}`, expires_in: 3600,
  user: { id: 'u1', email: 'a@b.c', otros: true },
});
const stored = (expiresAt) => ({
  [STORAGE_KEY]: JSON.stringify({ accessToken: 'guardado', refreshToken: 'r0', expiresAt, user: { id: 'u1', email: 'a@b.c' } }),
});

function make({ storage = mockStorage(), now = () => NOW } = {}, ...responses) {
  const fetchImpl = mockFetch(...responses);
  const http = createHttp({ url: URL, anonKey: KEY, fetchImpl });
  return { auth: createAuth({ http, storage, now }), http, fetchImpl, storage };
}
const bodyOf = (fetchImpl, call = 0) => JSON.parse(fetchImpl.mock.calls[call][1].body);

describe('registro', () => {
  it('guarda la sesión y envía el nombre de detective', async () => {
    const { auth, fetchImpl, storage } = make({}, reply(tokenResponse()));
    expect(await auth.signUp({ email: 'a@b.c', password: 'secreto', username: 'Bruno' })).toBe(true);
    expect(fetchImpl.mock.calls[0][0]).toBe(`${URL}/auth/v1/signup`);
    expect(bodyOf(fetchImpl)).toEqual({ email: 'a@b.c', password: 'secreto', data: { username: 'Bruno' } });
    expect(auth.user).toEqual({ id: 'u1', email: 'a@b.c' });
    expect(JSON.parse(storage.getItem(STORAGE_KEY)).expiresAt).toBe(NOW + 3_600_000);
  });

  it('devuelve false si hay que confirmar el correo', async () => {
    const { auth } = make({}, reply({ id: 'u1' }));
    expect(await auth.signUp({ email: 'a', password: 'b', username: 'c' })).toBe(false);
    expect(auth.session).toBeNull();
  });
});

describe('inicio y cierre de sesión', () => {
  it('inicia sesión y avisa a los suscriptores', async () => {
    const { auth, fetchImpl } = make({}, reply(tokenResponse()));
    const listener = vi.fn();
    const stop = auth.onChange(listener);
    expect((await auth.signIn({ email: 'a', password: 'b' })).id).toBe('u1');
    expect(fetchImpl.mock.calls[0][0]).toContain('grant_type=password');
    expect(listener).toHaveBeenCalledWith(auth.session);
    stop();
    await auth.signOut();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('propaga las credenciales incorrectas', async () => {
    const { auth } = make({}, reply({ error_code: 'invalid_credentials' }, 400));
    await expect(auth.signIn({ email: 'a', password: 'b' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  });

  it('cierra la sesión aunque falle la red, y sin sesión no llama al servidor', async () => {
    const { auth, fetchImpl, storage } = make({ storage: mockStorage(stored(NOW * 10)) }, new Error('sin red'));
    await auth.signOut();
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer guardado');
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    await auth.signOut();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('consulta el usuario con su token', async () => {
    const { auth, fetchImpl } = make({ storage: mockStorage(stored(NOW * 10)) }, reply({ id: 'u1' }));
    expect(await auth.fetchUser()).toEqual({ id: 'u1' });
    expect(fetchImpl.mock.calls[0][0]).toBe(`${URL}/auth/v1/user`);
  });
});

describe('token', () => {
  it('recupera la sesión guardada y tolera datos corruptos', async () => {
    expect(await make({ storage: mockStorage(stored(NOW * 10)) }).auth.getToken()).toBe('guardado');
    const broken = make({ storage: mockStorage({ [STORAGE_KEY]: '{{{' }) }).auth;
    expect(broken.user).toBeNull();
    expect(await broken.getToken()).toBeNull();
    await expect(broken.refresh()).rejects.toMatchObject({ code: 'no_session' });
  });

  it('usa el reloj real por defecto', async () => {
    const http = createHttp({ url: URL, anonKey: KEY, fetchImpl: mockFetch() });
    const auth = createAuth({ http, storage: mockStorage(stored(Date.now() + 3_600_000)) });
    expect(await auth.getToken()).toBe('guardado');
  });

  it('se renueva si va a caducar, con una sola llamada compartida', async () => {
    const { auth, fetchImpl } = make({ storage: mockStorage(stored(NOW + 30_000)) }, reply(tokenResponse(2)));
    expect(await Promise.all([auth.getToken(), auth.getToken(), auth.refresh()])).toEqual(['acceso2', 'acceso2', 'acceso2']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(bodyOf(fetchImpl)).toEqual({ refresh_token: 'r0' });
    expect(await auth.getToken()).toBe('acceso2');
  });

  it.each([
    ['un rechazo del servidor cierra la sesión', reply({}, 400), true],
    ['un fallo de red la conserva', new Error('red'), false],
    ['un 500 la conserva', reply({}, 500), false],
    ['un 429 la conserva', reply({}, 429), false],
  ])('%s', async (_, response, closed) => {
    const { auth } = make({ storage: mockStorage(stored(NOW)) }, response);
    await expect(auth.refresh()).rejects.toThrow();
    expect(auth.session === null).toBe(closed);
  });
});
