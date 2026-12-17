-- ============================================================================
-- 007 · DURACIÓN ELEGIBLE
-- Quien crea la sala decide cuántos minutos dura el duelo (de 2 a 20; por defecto, 6).
-- ============================================================================
alter table public.games
  add column minutes smallint not null default 6 check (minutes between 2 and 20);

-- La función anterior pasa a ser interna; la pública le añade la duración.
alter function public.create_game(boolean) rename to build_game;
alter function public.build_game(boolean) set schema private;
revoke execute on function private.build_game(boolean) from public, anon, authenticated;

create function public.create_game(p_is_public boolean default true, p_minutes int default 6) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_room jsonb;
begin
  if p_minutes is null or p_minutes not between 2 and 20 then raise exception 'invalid_minutes'; end if;
  v_room := private.build_game(p_is_public);
  update public.games set minutes = p_minutes where id = (v_room ->> 'id')::uuid;
  return v_room;
end $$;
revoke execute on function public.create_game(boolean, int) from public, anon;
grant execute on function public.create_game(boolean, int) to authenticated;

create or replace function public.start_game(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.games := private.lock_game(p_game_id);
begin
  if g.status <> 'waiting' then return; end if;
  if g.host_id <> auth.uid() then raise exception 'only_host'; end if;
  if g.guest_id is null or not (g.host_ready and g.guest_ready) then raise exception 'not_ready'; end if;

  update public.games
  set status = 'playing', started_at = now(), ends_at = now() + make_interval(mins => g.minutes)
  where id = p_game_id;
  insert into public.game_heartbeats (game_id, player) values (p_game_id, 1), (p_game_id, 2)
  on conflict (game_id, player) do update set last_seen = now();
  perform private.emit(p_game_id, 'state', '{"status":"playing"}');
end $$;

-- La lista de salas en espera muestra la duración.
create or replace view public.waiting_games with (security_invoker = true) as
  select g.id, g.code, p.username as host_name, g.created_at, g.minutes
  from public.games g
  join public.profiles p on p.id = g.host_id
  join public.game_heartbeats h on h.game_id = g.id and h.player = 1
  where g.status = 'waiting' and g.is_public and g.guest_id is null
    and h.last_seen > now() - interval '45 seconds';
