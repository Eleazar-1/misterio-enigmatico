-- ============================================================================
-- 008 · PARTIDAS DESDE 1 MINUTO
-- La duración del duelo pasa a ser de 1 a 20 minutos (antes, de 2 a 20).
-- ============================================================================
alter table public.games drop constraint games_minutes_check;
alter table public.games add constraint games_minutes_check check (minutes between 1 and 20);

create or replace function public.create_game(p_is_public boolean default true, p_minutes int default 6) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_room jsonb;
begin
  if p_minutes is null or p_minutes not between 1 and 20 then raise exception 'invalid_minutes'; end if;
  v_room := private.build_game(p_is_public);
  update public.games set minutes = p_minutes where id = (v_room ->> 'id')::uuid;
  return v_room;
end $$;
