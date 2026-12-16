-- ============================================================================
-- 002 · SEGURIDAD
-- Dos capas: GRANT decide qué tablas/columnas toca cada rol; RLS decide qué filas.
-- Nadie modifica una partida directamente: solo las RPC "security definer" de 003.
-- ============================================================================

alter table public.profiles         enable row level security;
alter table public.puzzles          enable row level security;
alter table public.puzzle_solutions enable row level security;  -- sin políticas: nadie la lee
alter table public.solo_progress    enable row level security;
alter table public.games            enable row level security;
alter table public.game_steals      enable row level security;
alter table public.game_heartbeats  enable row level security;
alter table public.game_moves       enable row level security;

-- Supabase concede todo por defecto: se retira y se da solo lo necesario.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.profiles, public.ranking to anon, authenticated;
grant update (username) on public.profiles to authenticated;
grant select (id, chapter, title, type, kind, difficulty, points, statement, options, config)
  on public.puzzles to authenticated;             -- ni "hints" ni "explanation"
grant select on public.solo_progress, public.games, public.waiting_games,
                public.game_steals, public.game_moves, public.game_heartbeats to authenticated;

create policy "perfiles públicos (ranking)" on public.profiles
  for select to anon, authenticated using (true);
create policy "cada uno cambia su nombre" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "enigmas para usuarios registrados" on public.puzzles
  for select to authenticated using (true);

create policy "cada uno ve su progreso" on public.solo_progress
  for select to authenticated using (user_id = (select auth.uid()));

create policy "participantes o salas públicas en espera" on public.games
  for select to authenticated using (
    (select auth.uid()) in (host_id, guest_id)
    or (status = 'waiting' and is_public)
  );

create policy "latidos (los usa la vista waiting_games)" on public.game_heartbeats
  for select to authenticated using (true);

create policy "mis robos en curso" on public.game_steals
  for select to authenticated using (exists (
    select 1 from public.games g
    where g.id = game_id
      and (select auth.uid()) = case player when 1 then g.host_id else g.guest_id end
  ));

create policy "jugadas de mis partidas" on public.game_moves
  for select to authenticated using (exists (
    select 1 from public.games g
    where g.id = game_id and (select auth.uid()) in (g.host_id, g.guest_id)
  ));

-- ---------------------------------------------------------------------------
-- Realtime: el canal privado "game:<uuid>" es solo para los dos participantes.
-- ---------------------------------------------------------------------------
create function private.is_player_of_topic(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_topic !~ '^game:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  return exists (
    select 1 from public.games g
    where g.id = substr(p_topic, 6)::uuid and (select auth.uid()) in (g.host_id, g.guest_id)
  );
end $$;

create policy "los jugadores reciben su partida" on realtime.messages
  for select to authenticated using (
    extension in ('broadcast', 'presence')
    and private.is_player_of_topic((select realtime.topic()))
  );

-- Los clientes solo pueden anunciar su presencia. Los broadcast los emite la base de
-- datos, así que un jugador no puede falsificar un diff del tablero.
create policy "los jugadores anuncian su presencia" on realtime.messages
  for insert to authenticated with check (
    extension = 'presence'
    and private.is_player_of_topic((select realtime.topic()))
  );

-- Canal "lobby": cambios de la tabla games para refrescar las salas en espera.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  alter publication supabase_realtime add table public.games;
end $$;
