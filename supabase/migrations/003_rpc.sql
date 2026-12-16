-- ============================================================================
-- 003 · FUNCIONES
-- Las de "private" son las reglas del juego (gemelas de src/logic). Las de "public"
-- son la API: comprueban auth.uid() y son la única forma de modificar una partida.
-- Los errores se lanzan con un código corto (p. ej. 'room_full') que traduce la interfaz.
-- ============================================================================

-- ---------------------------------------------------------------- respuestas --

-- Gemela de src/logic/answers.js
create function private.normalize_answer(p_type text, p_raw text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := coalesce(p_raw, '');
begin
  if p_type = 'number' then
    v := substring(regexp_replace(trim(v), ',', '.') from '^(-?\d{1,9}(?:\.\d{1,6})?)\D*$');
    return coalesce(trim_scale(v::numeric)::text, '');
  elsif p_type = 'interactive' then
    return split_part(regexp_replace(v, '\s', '', 'g'), '#', 1);
  end if;
  v := translate(lower(v), 'áàäâãéèëêíìïîóòöôõúùüûñç', 'aaaaaeeeeiiiiooooouuuunc');
  v := regexp_replace(v, '[^a-z0-9 ]', ' ', 'g');
  return trim(regexp_replace(v, ' +', ' ', 'g'));
end $$;

create function private.check_answer(p_puzzle_id int, p_raw text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.normalize_answer(p.type, p_raw) <> '' and exists (
      select 1 from unnest(string_to_array(s.answer, '|')) as option
      where private.normalize_answer(p.type, option) = private.normalize_answer(p.type, p_raw))
    from public.puzzles p join public.puzzle_solutions s on s.puzzle_id = p.id
    where p.id = p_puzzle_id), false)
$$;

-- --------------------------------------------------------- reglas del tablero --

create function private.epoch_ms(p_at timestamptz) returns bigint
language sql immutable set search_path = '' as $$
  select floor(extract(epoch from p_at) * 1000)::bigint
$$;

-- Valor de una casilla (índice desde 0): dificultad×10, +10 en el anillo interior, +30 en el centro.
create function private.cell_value(p_difficulty int, p_idx int, p_size int) returns int
language sql immutable set search_path = '' as $$
  select p_difficulty * 10 + case
    greatest(abs(p_idx / p_size - (p_size - 1) / 2.0), abs(p_idx % p_size - (p_size - 1) / 2.0))
    when 0 then 30 when 1 then 10 else 0 end
$$;

create function private.is_adjacent(p_owners smallint[], p_size int, p_player int, p_idx int)
returns boolean language sql immutable set search_path = '' as $$
  select (p_idx >= p_size                     and p_owners[p_idx - p_size + 1] = p_player)
      or (p_idx % p_size > 0                  and p_owners[p_idx]              = p_player)
      or (p_idx % p_size < p_size - 1         and p_owners[p_idx + 2]          = p_player)
      or (p_idx < p_size * (p_size - 1)       and p_owners[p_idx + p_size + 1] = p_player)
$$;

-- Bloque 2×2 que se fusiona al conquistar p_idx (esquina superior izquierda) o null.
-- Si hay varios posibles: el de mayor valor y, a igualdad, el de índice menor.
create function private.find_merge(
  p_owners smallint[], p_vals smallint[], p_merged smallint[], p_size int, p_player int, p_idx int)
returns int language sql immutable set search_path = '' as $$
  select t.tl
  from generate_series(greatest(p_idx / p_size - 1, 0), least(p_idx / p_size, p_size - 2)) as r
  cross join generate_series(greatest(p_idx % p_size - 1, 0), least(p_idx % p_size, p_size - 2)) as c
  cross join lateral (select r * p_size + c as tl) as t
  cross join lateral (
    select bool_and(p_owners[i + 1] = p_player and p_merged[i + 1] = 0) as ok,
           sum(p_vals[i + 1]) as total
    from unnest(array[t.tl, t.tl + 1, t.tl + p_size, t.tl + p_size + 1]) as i
  ) as block
  where block.ok
  order by block.total desc, t.tl
  limit 1
$$;

create function private.score_of(
  p_owners smallint[], p_vals smallint[], p_player int, out points int, out cells int)
language sql immutable set search_path = '' as $$
  select coalesce(sum(v), 0)::int, count(*)::int
  from unnest(p_owners, p_vals) as t(o, v) where o = p_player
$$;

create function private.decide_winner(p_owners smallint[], p_vals smallint[]) returns int
language sql immutable set search_path = '' as $$
  select case
    when (h.points, h.cells) > (g.points, g.cells) then 1
    when (h.points, h.cells) < (g.points, g.cells) then 2
    else 0 end
  from private.score_of(p_owners, p_vals, 1) h, private.score_of(p_owners, p_vals, 2) g
$$;

create function private.solo_points(p_base int, p_fails int, p_perfect boolean) returns int
language sql immutable set search_path = '' as $$
  select round(p_base * greatest(40, 100 - p_fails * 10) / 100.0)::int
       + case when p_perfect then 10 else 0 end
$$;

-- Motivo por el que NO se puede atacar, o null si se puede (= checkAttack de rules.js).
create function private.attack_denied(g public.games, p_player int, p_idx int, p_now_ms bigint)
returns text language plpgsql immutable set search_path = '' as $$
declare
  v_owner int;
begin
  if p_idx is null or p_idx < 0 or p_idx >= g.size * g.size then return 'invalid'; end if;
  v_owner := g.owners[p_idx + 1];
  if v_owner = p_player then return 'own'; end if;
  if v_owner <> 0 and p_idx in (0, g.size * g.size - 1) then return 'base'; end if;
  if g.merged[p_idx + 1] <> 0 then return 'fused'; end if;
  if not private.is_adjacent(g.owners, g.size, p_player, p_idx) then return 'not_adjacent'; end if;
  if (case p_player when 1 then g.locks_host else g.locks_guest end)[p_idx + 1] > p_now_ms then
    return 'locked';
  end if;
  return null;
end $$;

-- ------------------------------------------------------------------ partidas --

-- Broadcast desde la base de datos por el canal privado de la partida.
create function private.emit(p_game_id uuid, p_event text, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$
  select realtime.send(p_payload, p_event, 'game:' || p_game_id, true)
$$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  return auth.uid();
end $$;

create function private.player_of(g public.games, p_user uuid) returns int
language sql immutable set search_path = '' as $$
  select case p_user when g.host_id then 1 when g.guest_id then 2 end
$$;

-- Lee y bloquea la partida (FOR UPDATE: las jugadas de los dos se procesan en serie).
create function private.lock_game(p_game_id uuid) returns public.games
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
begin
  select * into g from public.games where id = p_game_id for update;
  if not found then raise exception 'game_not_found'; end if;
  if private.player_of(g, private.require_user()) is null then raise exception 'not_a_player'; end if;
  return g;
end $$;

-- Cierra la partida una sola vez (idempotente) y reparte los puntos de detective.
create function private.finish_game(p_game_id uuid, p_abandoned_by int default 0) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g        public.games;
  v_winner int;
begin
  select * into g from public.games where id = p_game_id for update;
  if not found or g.status <> 'playing' then return; end if;

  v_winner := case p_abandoned_by when 1 then 2 when 2 then 1
              else private.decide_winner(g.owners, g.vals) end;

  update public.games
  set status = case when p_abandoned_by = 0 then 'finished' else 'abandoned' end, winner = v_winner
  where id = p_game_id;

  -- victoria 30 · derrota 10 · empate 20 · abandono 0
  update public.profiles p
  set points = p.points + case
    when t.player = p_abandoned_by then 0
    when v_winner = 0 then 20
    when v_winner = t.player then 30
    else 10 end
  from (values (g.host_id, 1), (g.guest_id, 2)) as t(user_id, player)
  where p.id = t.user_id;

  perform private.emit(p_game_id, 'state', jsonb_build_object(
    'status', case when p_abandoned_by = 0 then 'finished' else 'abandoned' end, 'winner', v_winner));
end $$;

-- Saca al usuario de cualquier otra sala de espera.
create function private.leave_waiting_rooms(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in select id from public.games where host_id = p_user and status = 'waiting' loop
    perform private.emit(r.id, 'state', '{"status":"closed"}');
    delete from public.games where id = r.id;
  end loop;
  for r in update public.games set guest_id = null, guest_ready = false
           where guest_id = p_user and status = 'waiting' returning id loop
    perform private.emit(r.id, 'state', '{"status":"waiting"}');
  end loop;
end $$;

create function public.server_time() returns bigint
language sql volatile security definer set search_path = '' as $$
  select private.epoch_ms(clock_timestamp())
$$;

create function public.create_game(p_is_public boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c_size     constant int  := 5;
  c_total    constant int  := c_size * c_size;
  v_user     uuid := private.require_user();
  v_puzzles  smallint[];
  v_vals     smallint[];
  v_owners   smallint[] := array_fill(0::smallint, array[c_total]);
  v_code     text;
  v_id       uuid;
begin
  perform private.leave_waiting_rooms(v_user);

  -- 25 enigmas al azar; "pos" es la casilla (desde 0) que le toca a cada uno.
  select array_agg(id order by pos), array_agg(private.cell_value(difficulty, pos, c_size) order by pos)
  into v_puzzles, v_vals
  from (select id, difficulty, (row_number() over (order by random()) - 1)::int as pos
        from public.puzzles order by pos limit c_total) as picked;

  v_owners[1] := 1;  v_owners[c_total] := 2;
  v_vals[1]   := 0;  v_vals[c_total]   := 0;

  loop
    select string_agg(substr(c_alphabet, 1 + floor(random() * length(c_alphabet))::int, 1), '')
    into v_code from generate_series(1, 6);

    insert into public.games (code, is_public, host_id, size, owners, vals, merged, puzzle_ids,
                              locks_host, locks_guest)
    values (v_code, coalesce(p_is_public, true), v_user, c_size, v_owners, v_vals,
            array_fill(0::smallint, array[c_total]), v_puzzles,
            array_fill(0::bigint, array[c_total]), array_fill(0::bigint, array[c_total]))
    on conflict (code) do nothing
    returning id into v_id;
    exit when v_id is not null;   -- si el código ya existía, se prueba otro
  end loop;

  insert into public.game_heartbeats (game_id, player) values (v_id, 1);
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Idempotente: quien ya está dentro recibe el id (sirve para recargar la página).
create function public.join_game(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_code text := upper(trim(p_code));
  g      public.games;
begin
  select * into g from public.games where code = v_code;
  if not found then raise exception 'game_not_found'; end if;
  if v_user in (g.host_id, g.guest_id) then return g.id; end if;
  if g.status <> 'waiting' or g.guest_id is not null then raise exception 'room_full'; end if;

  perform private.leave_waiting_rooms(v_user);

  -- Atómico: si dos personas entran a la vez, solo una cumple "guest_id is null".
  update public.games set guest_id = v_user, guest_ready = false
  where id = g.id and status = 'waiting' and guest_id is null;
  if not found then raise exception 'room_full'; end if;

  perform private.emit(g.id, 'state', '{"status":"waiting"}');
  return g.id;
end $$;

create function public.set_ready(p_game_id uuid, p_ready boolean default true) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.games := private.lock_game(p_game_id);
begin
  if g.status <> 'waiting' then return; end if;
  if private.player_of(g, auth.uid()) = 1 then
    update public.games set host_ready = p_ready where id = p_game_id;
  else
    update public.games set guest_ready = p_ready where id = p_game_id;
  end if;
  perform private.emit(p_game_id, 'state', '{"status":"waiting"}');
end $$;

create function public.start_game(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.games := private.lock_game(p_game_id);
begin
  if g.status <> 'waiting' then return; end if;
  if g.host_id <> auth.uid() then raise exception 'only_host'; end if;
  if g.guest_id is null or not (g.host_ready and g.guest_ready) then raise exception 'not_ready'; end if;

  update public.games
  set status = 'playing', started_at = now(), ends_at = now() + interval '6 minutes'
  where id = p_game_id;
  insert into public.game_heartbeats (game_id, player) values (p_game_id, 1), (p_game_id, 2)
  on conflict (game_id, player) do update set last_seen = now();
  perform private.emit(p_game_id, 'state', '{"status":"playing"}');
end $$;

-- ----------------------------------------------------------------------------
-- LA JUGADA. Devuelve siempre { correct, claimed, version, ... } y además:
--   reason           por qué no se ha aceptado ('taken', 'locked', 'finished'…)
--   lock_until       si falla: epoch ms hasta el que queda bloqueada para ti
--   extra_puzzle_id  si es un robo y falta resolver el enigma extra
--   diff             si conquista: el mismo cambio parcial que recibe el rival
-- p_steal indica que el jugador sabe que la casilla es del rival: si la creía libre y
-- se le han adelantado, recibe 'taken' en lugar de empezar un robo sin querer.
-- ----------------------------------------------------------------------------
create function public.submit_answer(
  p_game_id uuid, p_cell int, p_answer text, p_steal boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g         public.games := private.lock_game(p_game_id);
  v_player  int    := private.player_of(g, auth.uid());
  v_now     timestamptz := clock_timestamp();  -- now() sería la hora de antes de esperar el bloqueo
  v_now_ms  bigint := private.epoch_ms(v_now);
  i         int    := p_cell + 1;              -- índice de Postgres
  v_owner   int;
  v_reason  text;
  v_extra   int;
  v_puzzle  int;
  v_until   bigint;
  v_block   int;
  v_cell    int;
  v_version int;
  v_diff    jsonb;
  v_full    boolean;
  v_result  jsonb := jsonb_build_object('correct', false, 'claimed', false, 'version', g.version);
begin
  if g.status = 'playing' and v_now >= g.ends_at then
    perform private.finish_game(p_game_id);
    return v_result || '{"reason":"finished"}';
  elsif g.status <> 'playing' then
    return v_result || '{"reason":"finished"}';
  end if;

  v_owner := g.owners[i];
  if v_owner = 3 - v_player and not p_steal then
    return v_result || '{"reason":"taken"}';
  end if;
  v_reason := private.attack_denied(g, v_player, p_cell, v_now_ms);
  if v_reason is not null then
    return v_result || jsonb_build_object('reason', v_reason);
  end if;

  -- En un robo, primero se resuelve el enigma de la casilla y después uno extra.
  if v_owner <> 0 then
    select puzzle_id into v_extra from public.game_steals
    where game_id = p_game_id and player = v_player and cell = p_cell and not done;
  end if;
  v_puzzle := coalesce(v_extra, g.puzzle_ids[i]);

  if not private.check_answer(v_puzzle, p_answer) then
    insert into public.game_moves (game_id, player, cell, correct) values (p_game_id, v_player, p_cell, false);
    v_until := v_now_ms + 15000;
    if v_player = 1 then
      update public.games set locks_host[i] = v_until where id = p_game_id;
    else
      update public.games set locks_guest[i] = v_until where id = p_game_id;
    end if;
    perform private.emit(p_game_id, 'lock',
      jsonb_build_object('player', v_player, 'idx', p_cell, 'until', v_until));
    return v_result || jsonb_build_object('lock_until', v_until);
  end if;

  insert into public.game_moves (game_id, player, cell, correct) values (p_game_id, v_player, p_cell, true);
  v_result := v_result || jsonb_build_object('correct', true,
    'explanation', (select explanation from public.puzzles where id = v_puzzle));

  if v_owner <> 0 and v_extra is null then
    -- Enigma extra: uno que no haya salido todavía en esta partida (si quedan).
    select p.id into v_extra from public.puzzles p
    order by (p.id = any(g.puzzle_ids) or exists (
                select 1 from public.game_steals s where s.game_id = p_game_id and s.puzzle_id = p.id)),
             random()
    limit 1;
    insert into public.game_steals (game_id, player, cell, puzzle_id)
    values (p_game_id, v_player, p_cell, v_extra)
    on conflict (game_id, player, cell, puzzle_id) do update set done = false;
    return v_result || jsonb_build_object('extra_puzzle_id', v_extra);
  end if;

  -- CONQUISTA ATÓMICA: solo se toca una casilla y solo si su dueño no ha cambiado.
  update public.games set owners[i] = v_player, version = version + 1
  where id = p_game_id and owners[i] = v_owner and status = 'playing'
  returning owners, version into g.owners, v_version;
  if not found then
    return v_result || '{"reason":"taken"}';
  end if;
  update public.game_steals set done = true
  where game_id = p_game_id and player = v_player and cell = p_cell;

  -- FUSIÓN: duplica las cuatro casillas del bloque.
  v_block := private.find_merge(g.owners, g.vals, g.merged, g.size, v_player, p_cell);
  if v_block is not null then
    foreach v_cell in array array[v_block, v_block + 1, v_block + g.size, v_block + g.size + 1] loop
      g.vals[v_cell + 1]   := g.vals[v_cell + 1] * 2;
      g.merged[v_cell + 1] := v_block + 1;
    end loop;
  end if;

  update public.games
  set vals = g.vals, merged = g.merged,
      score_host  = (private.score_of(g.owners, g.vals, 1)).points,
      score_guest = (private.score_of(g.owners, g.vals, 2)).points
  where id = p_game_id;

  -- Solo viaja este diff (unos 60 bytes), nunca el tablero entero.
  v_diff := jsonb_build_object('v', v_version, 'idx', p_cell, 'owner', v_player,
                               'val', g.vals[i], 'b', v_block);
  perform private.emit(p_game_id, 'cell', v_diff);

  v_full := not (0 = any(g.owners));
  if v_full then
    perform private.finish_game(p_game_id);
  end if;
  return v_result || jsonb_build_object('claimed', true, 'version', v_version, 'diff', v_diff);
end $$;

-- La llama cualquiera de los clientes cuando su reloj llega a 0; da igual si llegan las dos.
create function public.finish_if_expired(p_game_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g public.games := private.lock_game(p_game_id);
begin
  if g.status = 'playing' and clock_timestamp() >= g.ends_at then
    perform private.finish_game(p_game_id);
    return true;
  end if;
  return g.status in ('finished', 'abandoned');
end $$;

create function public.leave_game(p_game_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g        public.games := private.lock_game(p_game_id);
  v_player int := private.player_of(g, auth.uid());
begin
  if g.status = 'playing' then
    if clock_timestamp() >= g.ends_at then
      perform private.finish_game(p_game_id);
    else
      perform private.finish_game(p_game_id, v_player);
    end if;
  elsif g.status = 'waiting' and v_player = 1 then
    perform private.emit(p_game_id, 'state', '{"status":"closed"}');
    delete from public.games where id = p_game_id;
  elsif g.status = 'waiting' then
    update public.games set guest_id = null, guest_ready = false where id = p_game_id;
    perform private.emit(p_game_id, 'state', '{"status":"waiting"}');
  end if;
end $$;

-- Latido: demuestra al servidor que el jugador sigue ahí (cada 10 s).
create function public.ping_game(p_game_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.game_heartbeats h set last_seen = now()
  from public.games g
  where h.game_id = p_game_id and g.id = h.game_id and g.status in ('waiting', 'playing')
    and auth.uid() = case h.player when 1 then g.host_id else g.guest_id end
$$;

-- El rival se ha ido: solo se concede si lleva 30 s sin latidos (no basta con decirlo).
create function public.claim_abandonment(p_game_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  g       public.games := private.lock_game(p_game_id);
  v_rival int := 3 - private.player_of(g, auth.uid());
begin
  if g.status <> 'playing' then return g.status = 'abandoned'; end if;
  if exists (select 1 from public.game_heartbeats where game_id = p_game_id and player = v_rival
             and last_seen > clock_timestamp() - interval '30 seconds') then
    return false;
  end if;
  perform private.finish_game(p_game_id, v_rival);
  return true;
end $$;

create function public.send_emote(p_game_id uuid, p_emote int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  v_player int;
begin
  select * into g from public.games where id = p_game_id;
  v_player := private.player_of(g, private.require_user());
  if v_player is null then raise exception 'not_a_player'; end if;
  if p_emote between 0 and 5 then
    perform private.emit(p_game_id, 'chat_emote', jsonb_build_object('player', v_player, 'emote', p_emote));
  end if;
end $$;

-- ---------------------------------------------------------------- solitario --

-- p_hints_used es solo informativo: el servidor cuenta las pistas en use_hint().
create function public.submit_solo_answer(p_puzzle_id int, p_answer text, p_hints_used int default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user    uuid := private.require_user();
  z         public.puzzles;
  s         public.solo_progress;
  v_moves   text := split_part(p_answer, '#', 2);
  v_points  int;
  v_candles int;
begin
  select * into z from public.puzzles where id = p_puzzle_id;
  if not found then raise exception 'puzzle_not_found'; end if;
  if z.chapter > 1 and 7 > (
      select count(*) from public.solo_progress sp join public.puzzles p on p.id = sp.puzzle_id
      where sp.user_id = v_user and sp.solved and p.chapter = z.chapter - 1) then
    raise exception 'chapter_locked';
  end if;

  insert into public.solo_progress (user_id, puzzle_id) values (v_user, p_puzzle_id)
  on conflict do nothing;
  select * into s from public.solo_progress
  where user_id = v_user and puzzle_id = p_puzzle_id for update;

  if not private.check_answer(p_puzzle_id, p_answer) then
    if not s.solved then
      update public.solo_progress set attempts = least(attempts + 1, 1000)
      where user_id = v_user and puzzle_id = p_puzzle_id;
    end if;
    return jsonb_build_object('correct', false, 'points', 0, 'candles', 0, 'already_solved', s.solved);
  end if;

  if s.solved then  -- repasar un enigma no da puntos
    return jsonb_build_object('correct', true, 'points', 0, 'candles', 0, 'already_solved', true,
                              'explanation', z.explanation);
  end if;

  v_points := private.solo_points(z.points, s.attempts,
    coalesce((z.config ->> 'bonus')::boolean, false) and v_moves = z.config ->> 'min_moves');
  v_candles := case when s.attempts = 0 then 2 else 0 end;

  update public.solo_progress
  set solved = true, attempts = attempts + 1, points_awarded = v_points, solved_at = now()
  where user_id = v_user and puzzle_id = p_puzzle_id;
  update public.profiles
  set points = points + v_points, candles = candles + v_candles, solved_count = solved_count + 1
  where id = v_user;

  return jsonb_build_object('correct', true, 'points', v_points, 'candles', v_candles,
                            'already_solved', false, 'explanation', z.explanation);
end $$;

-- Compra la pista n (1-3) en orden. Las ya compradas se releen gratis.
create function public.use_hint(p_puzzle_id int, p_n int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.require_user();
  v_used int;
  v_cost int := case p_n when 3 then 2 else 1 end;
  v_hint text := (select hints ->> (p_n - 1) from public.puzzles where id = p_puzzle_id);
begin
  if v_hint is null or p_n < 1 then raise exception 'hint_not_found'; end if;

  insert into public.solo_progress (user_id, puzzle_id) values (v_user, p_puzzle_id)
  on conflict do nothing;
  select hints_used into v_used from public.solo_progress
  where user_id = v_user and puzzle_id = p_puzzle_id for update;

  if p_n > v_used + 1 then raise exception 'hint_out_of_order'; end if;
  if p_n = v_used + 1 then
    update public.profiles set candles = candles - v_cost where id = v_user and candles >= v_cost;
    if not found then raise exception 'not_enough_candles'; end if;
    update public.solo_progress set hints_used = p_n where user_id = v_user and puzzle_id = p_puzzle_id;
  end if;
  return v_hint;
end $$;

-- ----------------------------------------------------------------- permisos --
-- Por defecto cualquiera puede ejecutar una función nueva: se cierra todo y se abre lo justo.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public  from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function private.is_player_of_topic(text) to authenticated;  -- la usa la RLS

grant execute on function
  public.create_game(boolean), public.join_game(text), public.set_ready(uuid, boolean),
  public.start_game(uuid), public.submit_answer(uuid, int, text, boolean),
  public.finish_if_expired(uuid), public.leave_game(uuid), public.ping_game(uuid),
  public.claim_abandonment(uuid), public.send_emote(uuid, int), public.server_time(),
  public.submit_solo_answer(int, text, int), public.use_hint(int, int)
to authenticated;
