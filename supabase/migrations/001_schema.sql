-- ============================================================================
-- 001 · ESQUEMA: tablas, índices, vistas y alta automática de perfiles
-- ============================================================================

-- Funciones internas que la API REST no expone (PostgREST solo publica "public").
create schema if not exists private;

create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  username     text not null unique check (char_length(username) between 3 and 20),
  points       int  not null default 0,
  candles      int  not null default 10 check (candles >= 0),
  solved_count int  not null default 0,
  created_at   timestamptz not null default now()
);

create table public.puzzles (
  id          smallint primary key,
  chapter     smallint not null,
  title       text not null,
  type        text not null check (type in ('number', 'text', 'choice', 'interactive')),
  kind        text,
  difficulty  smallint not null check (difficulty between 1 and 5),
  points      smallint not null,
  statement   text not null,
  options     jsonb,
  config      jsonb not null default '{}',
  hints       jsonb not null,   -- sin permiso de lectura: se compran con use_hint()
  explanation text not null     -- sin permiso de lectura: llega al acertar
);

-- Respuestas válidas separadas por '|'. Ningún rol de la API puede leer esta tabla.
create table public.puzzle_solutions (
  puzzle_id smallint primary key references public.puzzles on delete cascade,
  answer    text not null
);

create table public.solo_progress (
  user_id        uuid     not null references public.profiles on delete cascade,
  puzzle_id      smallint not null references public.puzzles on delete cascade,
  solved         boolean  not null default false,
  attempts       smallint not null default 0,
  hints_used     smallint not null default 0,
  points_awarded smallint not null default 0,
  solved_at      timestamptz,
  primary key (user_id, puzzle_id)
);

-- ----------------------------------------------------------------------------
-- LA PARTIDA. El tablero es una matriz size×size APLANADA en arrays paralelos:
-- la casilla (fila, col) está en fila*size + col; en Postgres, +1 (empiezan en 1).
-- Así se modifica UNA casilla (owners[i] = p) sin reescribir las demás columnas.
-- ----------------------------------------------------------------------------
create table public.games (
  id          uuid primary key default gen_random_uuid(),
  code        char(6) not null unique,
  status      text not null default 'waiting'
              check (status in ('waiting', 'playing', 'finished', 'abandoned')),
  is_public   boolean not null default true,
  host_id     uuid not null references public.profiles on delete cascade,
  guest_id    uuid references public.profiles on delete cascade,
  host_ready  boolean not null default false,
  guest_ready boolean not null default false,
  size        smallint not null default 5,
  owners      smallint[] not null,   -- 0 libre · 1 anfitrión · 2 invitado
  vals        smallint[] not null,   -- valor de cada casilla (10..80, ×2 si se fusiona)
  merged      smallint[] not null,   -- 0 = sin fusionar · n = bloque con esquina sup. izda. n-1
  puzzle_ids  smallint[] not null,   -- enigma de cada casilla
  locks_host  bigint[] not null,     -- epoch ms hasta el que la casilla está bloqueada
  locks_guest bigint[] not null,
  version     int not null default 0,
  score_host  int not null default 0,
  score_guest int not null default 0,
  winner      smallint,              -- null en juego · 0 empate · 1 anfitrión · 2 invitado
  started_at  timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now(),
  check (cardinality(owners) = size * size and cardinality(vals) = size * size
     and cardinality(merged) = size * size and cardinality(puzzle_ids) = size * size
     and cardinality(locks_host) = size * size and cardinality(locks_guest) = size * size),
  check (guest_id is distinct from host_id)
);

-- Segundo enigma (extra) de un robo en curso.
create table public.game_steals (
  game_id   uuid     not null references public.games on delete cascade,
  player    smallint not null,
  cell      smallint not null,
  puzzle_id smallint not null references public.puzzles,
  done      boolean  not null default false,
  primary key (game_id, player, cell, puzzle_id)
);

-- Último latido de cada jugador. Va aparte para no reescribir (ni notificar) "games".
create table public.game_heartbeats (
  game_id   uuid     not null references public.games on delete cascade,
  player    smallint not null,
  last_seen timestamptz not null default now(),
  primary key (game_id, player)
);

-- Histórico de jugadas para auditoría.
create table public.game_moves (
  id         bigserial primary key,
  game_id    uuid     not null references public.games on delete cascade,
  player     smallint not null,
  cell       smallint not null,
  correct    boolean  not null,
  created_at timestamptz not null default now()
);

-- games(code) ya tiene índice por ser UNIQUE.
create index games_waiting_idx  on public.games (status, is_public);
create index games_host_idx     on public.games (host_id);
create index games_guest_idx    on public.games (guest_id);
create index solo_progress_user on public.solo_progress (user_id);
create index profiles_points    on public.profiles (points desc);
create index game_moves_game    on public.game_moves (game_id);

-- security_invoker: las vistas respetan la RLS de quien consulta.
create view public.ranking with (security_invoker = true) as
  select id, username, points, solved_count,
         rank() over (order by points desc) as position
  from public.profiles;

create view public.waiting_games with (security_invoker = true) as
  select g.id, g.code, p.username as host_name, g.created_at
  from public.games g
  join public.profiles p on p.id = g.host_id
  join public.game_heartbeats h on h.game_id = g.id and h.player = 1
  where g.status = 'waiting' and g.is_public and g.guest_id is null
    and h.last_seen > now() - interval '45 seconds';  -- el anfitrión sigue ahí

-- Al registrarse en Auth se crea el perfil con el nombre de detective elegido.
-- Nunca falla: si el nombre no sirve o ya existe, se le añade un sufijo.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name   text := left(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), 20);
  v_suffix text := '-' || left(replace(new.id::text, '-', ''), 6);
begin
  if char_length(v_name) < 3 then
    v_name := 'Detective' || v_suffix;
  end if;
  insert into public.profiles (id, username) values (new.id, v_name)
  on conflict (username) do nothing;
  if not found then
    insert into public.profiles (id, username) values (new.id, left(v_name, 13) || v_suffix);
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();
