-- ============================================================================
-- 006 · ENIGMAS GENERADOS PARA EL DUELO
-- Cada partida crea sus propios enigmas a partir de plantillas con datos al azar. El
-- servidor calcula la solución, que no sale de la base de datos. Los 50 enigmas escritos
-- a mano quedan solo para el modo de un jugador.
--
-- En games.puzzle_ids y game_steals.puzzle_id, el número pasa a ser el "slot" del enigma
-- dentro de la partida: 0-24 son las casillas y, a partir de 25, los extra de los robos.
-- ============================================================================

-- Las partidas abiertas usan la numeración antigua.
delete from public.games where status in ('waiting', 'playing');
alter table public.game_steals drop constraint game_steals_puzzle_id_fkey;

create table public.game_puzzles (
  game_id     uuid     not null references public.games on delete cascade,
  slot        smallint not null,
  title       text     not null,
  type        text     not null check (type in ('number', 'text', 'choice', 'interactive')),
  kind        text,
  difficulty  smallint not null check (difficulty between 1 and 5),
  statement   text     not null,
  options     jsonb,
  config      jsonb    not null,
  hints       jsonb    not null,   -- sin permiso de lectura
  explanation text     not null,   -- sin permiso de lectura
  answer      text     not null,   -- sin permiso de lectura
  primary key (game_id, slot)
);

-- Pistas compradas por cada jugador en un duelo.
create table public.game_hints (
  game_id uuid     not null references public.games on delete cascade,
  player  smallint not null,
  slot    smallint not null,
  used    smallint not null default 0,
  primary key (game_id, player, slot)
);

alter table public.game_puzzles enable row level security;
alter table public.game_hints   enable row level security;
revoke all on public.game_puzzles, public.game_hints from anon, authenticated;
grant select (game_id, slot, title, type, kind, difficulty, statement, options, config)
  on public.game_puzzles to authenticated;
grant select on public.game_hints to authenticated;

-- Solo los jugadores y solo cuando ya ha empezado: nadie puede preparárselos en la espera.
create policy "enigmas de mi partida empezada" on public.game_puzzles
  for select to authenticated using (exists (
    select 1 from public.games g
    where g.id = game_id and g.status <> 'waiting' and (select auth.uid()) in (g.host_id, g.guest_id)
  ));

create policy "mis pistas compradas" on public.game_hints
  for select to authenticated using (exists (
    select 1 from public.games g
    where g.id = game_id
      and (select auth.uid()) = case player when 1 then g.host_id else g.guest_id end
  ));

-- --------------------------------------------------------------- utilidades --

-- Entero al azar entre p_min y p_max, ambos incluidos.
create function private.rand(p_min int, p_max int) returns int
language sql volatile set search_path = '' as $$
  select p_min + floor(random() * (p_max - p_min + 1))::int
$$;

create function private.pick(p_items text[]) returns text
language sql volatile set search_path = '' as $$
  select p_items[private.rand(1, cardinality(p_items))]
$$;

-- p_count elementos distintos al azar.
create function private.sample(p_items text[], p_count int) returns text[]
language sql volatile set search_path = '' as $$
  select array_agg(item) from (select item from unnest(p_items) as item order by random() limit p_count) as t
$$;

create function private.euros(p_cents int) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(p_cents / 100.0, 'FM9990.00'), '.', ',') || ' €'
$$;

-- Cifras bien colocadas y mal colocadas de p_guess respecto a p_code (tres cifras distintas).
create function private.code_marks(p_code text, p_guess text, out placed int, out misplaced int)
language sql immutable set search_path = '' as $$
  select count(*) filter (where substr(p_code, i, 1) = substr(p_guess, i, 1))::int,
         count(*) filter (where substr(p_code, i, 1) <> substr(p_guess, i, 1)
                            and strpos(p_code, substr(p_guess, i, 1)) > 0)::int
  from generate_series(1, 3) as i
$$;

-- --------------------------------------------------------------- plantillas --

create function private.duel_templates() returns text[]
language sql immutable set search_path = '' as $$
  select array['serie', 'campanadas', 'escalera', 'tren', 'edades', 'velocidad', 'saludos', 'cuadrados',
    'caminos', 'monedas', 'calcetines', 'cifrado', 'codigo', 'cifras', 'precios', 'cubo', 'cola',
    'calendario', 'testigos', 'farolas', 'mapa']
$$;

-- Código de tres cifras con pistas. Añade intentos al azar hasta que solo quede una solución.
create function private.generate_code() returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_all    text[];
  v_left   text[];
  v_next   text[];
  v_secret text;
  v_guess  text;
  v_clues  jsonb;
  v_text   text;
  m        record;
begin
  select array_agg(c) into v_all
  from (select lpad(n::text, 3, '0') as c from generate_series(0, 999) as n) as t
  where substr(c, 1, 1) <> substr(c, 2, 1) and substr(c, 1, 1) <> substr(c, 3, 1)
    and substr(c, 2, 1) <> substr(c, 3, 1);
  loop
    v_secret := private.pick(v_all);
    v_left := v_all;
    v_clues := '[]';
    for attempt in 1..25 loop
      v_guess := private.pick(v_all);
      continue when v_guess = v_secret;
      select * into m from private.code_marks(v_secret, v_guess);
      select array_agg(c) into v_next from unnest(v_left) as c
      where private.code_marks(c, v_guess) = (m.placed, m.misplaced);
      continue when cardinality(v_next) = cardinality(v_left);  -- no aporta nada
      v_left := v_next;
      v_text := case
        when m.placed + m.misplaced = 0 then 'Ninguna cifra correcta'
        else concat_ws('; ',
          case m.placed when 0 then null when 1 then '1 cifra en su sitio' else m.placed || ' cifras en su sitio' end,
          case m.misplaced when 0 then null when 1 then '1 cifra correcta, pero mal colocada'
            else m.misplaced || ' cifras correctas, pero mal colocadas' end) end;
      v_clues := v_clues || jsonb_build_array(jsonb_build_array(v_guess, v_text));
      exit when cardinality(v_left) = 1 or jsonb_array_length(v_clues) = 6;
    end loop;
    exit when cardinality(v_left) = 1;
  end loop;
  return jsonb_build_object('answer', v_secret, 'clues', v_clues);
end $$;

-- Tres testigos que se acusan entre sí, con una única combinación sin contradicciones.
create function private.generate_witnesses() returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  v_names  text[] := private.sample(array['Ana', 'Benito', 'Carla', 'Darío', 'Elsa', 'Fabio', 'Greta', 'Hugo', 'Lucía', 'Marcos'], 3);
  v_kind   int[];
  v_found  int;
  v_count  int;
  v_labels text[] := '{}';
  v_lines  text := '';
  v_truth  boolean[];
  v_says   boolean;
  v_ok     boolean;
  j int; k int;
begin
  -- Etiqueta de cada una de las 8 combinaciones (el bit i indica si la persona i dice la verdad).
  for w in 0..7 loop
    v_labels := v_labels || case w
      when 0 then 'Nadie' when 7 then 'Los tres'
      when 1 then 'Solo ' || v_names[1] when 2 then 'Solo ' || v_names[2] when 4 then 'Solo ' || v_names[3]
      when 3 then v_names[1] || ' y ' || v_names[2] when 5 then v_names[1] || ' y ' || v_names[3]
      else v_names[2] || ' y ' || v_names[3] end;
  end loop;
  loop
    v_kind := array[private.rand(1, 4), private.rand(1, 4), private.rand(1, 4)];
    v_count := 0;
    for w in 0..7 loop
      v_truth := array[w & 1 > 0, w & 2 > 0, w & 4 > 0];
      v_ok := true;
      for i in 1..3 loop
        j := i % 3 + 1;  k := (i + 1) % 3 + 1;
        v_says := case v_kind[i]
          when 1 then not v_truth[j] when 2 then not v_truth[k]
          when 3 then not v_truth[j] and not v_truth[k] else v_truth[j] end;
        v_ok := v_ok and v_says = v_truth[i];
      end loop;
      if v_ok then v_count := v_count + 1; v_found := w; end if;
    end loop;
    exit when v_count = 1;
  end loop;
  for i in 1..3 loop
    j := i % 3 + 1;  k := (i + 1) % 3 + 1;
    v_lines := v_lines || format('%s dice: «%s». ', v_names[i], case v_kind[i]
      when 1 then v_names[j] || ' miente' when 2 then v_names[k] || ' miente'
      when 3 then v_names[j] || ' y ' || v_names[k] || ' mienten' else v_names[j] || ' dice la verdad' end);
  end loop;
  return jsonb_build_object('answer', v_labels[v_found + 1], 'lines', v_lines, 'first', v_names[1],
    'options', to_jsonb(v_labels[v_found + 1] || private.sample(array_remove(v_labels, v_labels[v_found + 1]), 3)));
end $$;

-- Crea un enigma de la plantilla indicada con datos al azar y calcula su solución.
create function private.generate_puzzle(p_template text) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
  a int; b int; c int; n int;
  v_list    text[];
  v_word    text;
  v_coded   text;
  v_data    jsonb;
  v_title   text;
  v_type    text := 'number';
  v_kind    text;
  v_level   int;
  v_asker   text;
  v_text    text;
  v_options jsonb;
  v_config  jsonb := '{}';
  v_hints   text[];
  v_why     text;
  v_answer  text;
begin
  case p_template
  when 'serie' then
    a := private.rand(2, 3);  b := private.rand(-1, 5);  n := private.rand(2, 6);
    if b = 0 then b := 6; end if;
    v_list := array[n::text];
    for i in 1..4 loop n := n * a + b; v_list := v_list || n::text; end loop;
    v_answer := n * a + b;
    v_title := 'Los números de la tapa';  v_asker := 'relojero';  v_level := a;
    v_text := format('El relojero ha grabado esta serie: %s… Cada número sale del anterior siempre con la misma regla. ¿Cuál es el siguiente?', array_to_string(v_list, ', '));
    v_hints := array['La regla combina una multiplicación y una suma o una resta.',
      format('Cada número es el anterior multiplicado por %s y algo más (o menos).', a),
      format('Multiplica por %s y %s %s.', a, case when b > 0 then 'suma' else 'resta' end, abs(b))];
    v_why := format('Cada número es el anterior por %s %s %s: %s × %s %s %s = %s.', a, case when b > 0 then 'más' else 'menos' end, abs(b), n, a, case when b > 0 then '+' else '−' end, abs(b), v_answer);

  when 'campanadas' then
    a := private.rand(4, 8);  b := private.rand(9, 14);  c := private.rand(1, 4);
    v_answer := (b - 1) * c;
    v_title := 'Campanadas en la niebla';  v_asker := 'relojero';  v_level := 1;
    v_text := format('Un campanario tarda %s segundos en dar %s campanadas, siempre al mismo ritmo. ¿Cuántos segundos tarda en dar %s?', (a - 1) * c, a, b);
    v_hints := array['Cuenta los silencios entre campanadas, no las campanadas.',
      format('Entre %s campanadas hay %s silencios.', a, a - 1), format('Cada silencio dura %s s y ahora hay %s silencios.', c, b - 1)];
    v_why := format('%s campanadas tienen %s intervalos de %s s. %s campanadas tienen %s intervalos: %s segundos.', a, a - 1, c, b, b - 1, v_answer);

  when 'escalera' then
    a := private.rand(3, 6);  b := private.rand(1, a - 1);  n := private.rand(10, 25);
    v_answer := ceil((n - a)::numeric / (a - b))::int + 1;
    v_title := 'El gato del campanario';  v_asker := 'bibliotecaria';  v_level := 2;
    v_text := format('Un gato sube %s peldaños cada minuto, pero al final de cada minuto resbala %s. La escalera tiene %s peldaños. ¿En qué minuto llega arriba?', a, b, n);
    v_hints := array['Cuando llega arriba ya no resbala: el último minuto es distinto.',
      format('En cada minuto completo gana %s.', a - b), format('Le basta con llegar al peldaño %s: desde ahí sube %s de golpe.', n - a, a)];
    v_why := format('Cada minuto avanza %s. Cuando ya está en el peldaño %s o más, en el minuto siguiente sube %s y llega sin resbalar: minuto %s.', a - b, n - a, a, v_answer);

  when 'tren' then
    c := private.rand(10, 30);  a := private.rand(4, 10);  b := private.rand(10, 30);
    v_answer := a + b;
    v_title := 'El expreso de medianoche';  v_asker := 'cartero';  v_level := 2;
    v_text := format('Un tren de %s metros va a %s metros por segundo y cruza un túnel de %s metros. ¿Cuántos segundos pasan desde que entra la locomotora hasta que sale el último vagón?', a * c, c, b * c);
    v_hints := array['Cuando sale la locomotora, el tren todavía está dentro.', 'Suma la longitud del tren y la del túnel.', format('Son %s metros a %s metros por segundo.', (a + b) * c, c)];
    v_why := format('Recorre %s + %s = %s metros a %s m/s: %s segundos.', b * c, a * c, (a + b) * c, c, v_answer);

  when 'edades' then
    a := private.rand(3, 4);
    b := case a when 3 then private.rand(9, 15) else private.rand(6, 13) end;
    v_answer := b;
    v_title := 'Cumpleaños en la florería';  v_asker := 'florista';  v_level := 2;
    v_text := format('Una madre tiene %s veces la edad de su hija. Dentro de %s años tendrá justo el doble. ¿Cuántos años tiene ahora la hija?', a, (a - 2) * b);
    v_hints := array['Las dos cumplen los mismos años.', format('Si la hija tiene H, la madre tiene %s × H.', a), format('%sH + %s = 2 × (H + %s).', a, (a - 2) * b, (a - 2) * b)];
    v_why := format('%sH + %s = 2 × (H + %s), de donde H = %s.', a, (a - 2) * b, (a - 2) * b, b);

  when 'velocidad' then
    v_list := string_to_array(private.pick(array['30 60 40', '20 30 24', '40 60 48', '60 90 72', '20 60 30', '30 45 36',
      '45 90 60', '10 15 12', '12 24 16', '15 30 20', '24 40 30', '10 40 16', '30 70 42', '20 80 32', '15 60 24']), ' ');
    v_answer := v_list[3];
    v_title := 'La ronda del médico';  v_asker := 'medico';  v_level := 3;
    v_text := format('El médico va a un pueblo a %s km/h y vuelve por la misma carretera a %s km/h. ¿Cuál es su velocidad media en km/h en todo el viaje?', v_list[1], v_list[2]);
    v_hints := array['No es la media de las dos: pasa más tiempo yendo despacio.', format('Imagina que el pueblo está a %s km.', v_list[1]::int * v_list[2]::int),
      format('Serían %s km en %s horas.', 2 * v_list[1]::int * v_list[2]::int, v_list[1]::int + v_list[2]::int)];
    v_why := format('La media es 2 × %s × %s / (%s + %s) = %s km/h.', v_list[1], v_list[2], v_list[1], v_list[2], v_answer);

  when 'saludos' then
    n := private.rand(5, 12);
    v_answer := n * (n - 1) / 2;
    v_title := 'La recepción de la alcaldesa';  v_asker := 'alcaldesa';  v_level := 1;
    v_text := format('En una recepción, %s invitados se dan la mano, una vez cada pareja. ¿Cuántos apretones de manos hay?', n);
    v_hints := array[format('Cada invitado da la mano a otros %s.', n - 1), 'Si multiplicas, cuentas cada saludo dos veces.', format('Divide %s entre 2.', n * (n - 1))];
    v_why := format('%s × %s / 2 = %s.', n, n - 1, v_answer);

  when 'cuadrados' then
    n := private.rand(3, 8);
    v_answer := n * (n + 1) * (2 * n + 1) / 6;
    v_title := 'El suelo del salón';  v_asker := 'alcaldesa';  v_level := case when n < 6 then 2 else 3 end;
    v_text := format('Un suelo es una cuadrícula de %s×%s baldosas. ¿Cuántos cuadrados de cualquier tamaño hay en total?', n, n);
    v_hints := array['No todos los cuadrados son de una sola baldosa.', format('Hay %s de 1×1 y %s de 2×2.', n * n, (n - 1) * (n - 1)), format('Suma los cuadrados de los números del 1 al %s.', n)];
    v_why := format('%s = %s.', (select string_agg((i * i)::text, ' + ' order by i desc) from generate_series(1, n) as i), v_answer);

  when 'caminos' then
    a := private.rand(2, 4);  b := private.rand(2, 7 - a);
    n := 1;
    for i in 1..a loop n := n * (b + i) / i; end loop;
    v_answer := n;
    v_title := 'Atajos por el barrio viejo';  v_asker := 'elvira';  v_level := 3;
    v_text := format('Un barrio tiene %s manzanas de ancho y %s de alto. De la esquina inferior izquierda a la superior derecha, avanzando por las calles solo a la derecha o hacia arriba, ¿cuántos caminos distintos hay?', a, b);
    v_hints := array[format('Cada camino tiene %s pasos a la derecha y %s hacia arriba.', a, b),
      'Anota en cada cruce de cuántas formas se llega: es la suma del cruce de abajo y el de la izquierda.', format('Son las formas de elegir %s pasos de entre %s.', a, a + b)];
    v_why := format('De los %s pasos hay que elegir cuáles %s van a la derecha: %s caminos.', a + b, a, n);

  when 'monedas' then
    v_list := string_to_array(private.pick(array['3 5', '3 7', '4 5', '4 7', '5 7', '3 8', '3 10', '5 8', '4 9', '5 6', '3 11']), ' ');
    a := v_list[1];  b := v_list[2];
    v_answer := a * b - a - b;
    v_title := 'El cambio justo';  v_asker := 'panadero';  v_level := 4;
    v_text := format('En un mercado solo hay monedas de %s y de %s céntimos. ¿Cuál es la mayor cantidad de céntimos que NO se puede pagar exactamente?', a, b);
    v_hints := array['Haz una lista y marca las cantidades que sí se pueden pagar.',
      format('Si puedes pagar %s cantidades seguidas, puedes pagar todas las siguientes.', a), format('A partir de %s se puede pagar todo.', v_answer::int + 1)];
    v_why := format('El %s es imposible y los %s números siguientes se pueden pagar; a partir de ahí basta con añadir monedas de %s.', v_answer, a, a);

  when 'calcetines' then
    a := private.rand(2, 5);  b := private.rand(2, 4);  n := private.rand(6, 12);
    v_answer := a * (b - 1) + 1;
    v_title := 'El cajón a oscuras';  v_asker := 'sastre';  v_level := 2;
    v_text := format('En un cajón hay calcetines de %s colores, %s de cada color. Sin luz, ¿cuántos debes sacar como mínimo para tener seguro %s del mismo color?', a, n, b);
    v_hints := array['Ponte en el peor de los casos.', format('Con mala suerte puedes sacar %s de cada color.', b - 1), format('Eso son %s calcetines. ¿Qué pasa con el siguiente?', a * (b - 1))];
    v_why := format('Puedes sacar %s de cada uno de los %s colores, %s en total; el siguiente completa %s iguales: %s.', b - 1, a, a * (b - 1), b, v_answer);

  when 'cifrado' then
    v_word := private.pick(array['NIEBLA', 'FAROL', 'ENIGMA', 'RELOJ', 'CANDADO', 'PUENTE', 'TESORO', 'SECRETO', 'PUERTO', 'CARTERO',
      'VENTANA', 'LLAVE', 'BARCA', 'SOMBRA', 'MAPA', 'TORRE', 'ESPEJO', 'CAMPANA', 'MOLINO', 'PISTA', 'CARTA', 'PLAZA', 'CUADERNO', 'VIAJERO',
      'TINTA', 'LINTERNA', 'SOMBRERO', 'ARMARIO', 'PANADERO', 'BIBLIOTECA', 'CERRADURA', 'VECINO', 'JARDIN', 'FANTASMA', 'MISTERIO', 'COFRE']);
    a := private.rand(1, 3);
    select string_agg(chr(65 + (ascii(substr(v_word, i, 1)) - 65 + a) % 26), '' order by i) into v_coded
    from generate_series(1, length(v_word)) as i;
    v_answer := lower(v_word);
    v_title := 'Una nota en clave';  v_asker := 'cartero';  v_type := 'text';  v_level := a + 1;
    v_text := format('En una nota pone «%s». Cada letra se ha cambiado por la que está %s más adelante en el abecedario (sin contar la Ñ; después de la Z vuelve la A). ¿Qué palabra es?', v_coded, case a when 1 then 'un puesto' else a || ' puestos' end);
    v_hints := array['Hay que retroceder en el abecedario.', format('La primera letra es la %s.', left(v_word, 1)), format('Empieza por %s.', left(v_word, (length(v_word) + 1) / 2))];
    v_why := format('Retrocediendo %s en cada letra, %s se convierte en %s.', case a when 1 then 'un puesto' else a || ' puestos' end, v_coded, v_word);

  when 'codigo' then
    v_data := private.generate_code();
    v_answer := v_data ->> 'answer';
    v_title := 'La caja de los secretos';  v_asker := 'elvira';  v_type := 'text';  v_level := 5;
    v_text := 'Una caja se abre con un código de 3 cifras distintas, que puede empezar por 0. Alguien dejó anotados sus intentos y lo que averiguó con cada uno. ¿Cuál es el código?';
    v_config := jsonb_build_object('figure', 'safe', 'clues', v_data -> 'clues');
    v_hints := array['Empieza por los intentos que descartan más cifras.', format('La última cifra es un %s.', right(v_answer, 1)), format('La primera cifra es un %s.', left(v_answer, 1))];
    v_why := format('%s es el único código que cumple todas las pistas.', v_answer);

  when 'cifras' then
    a := private.rand(1, 7);  b := private.rand(a + 1, 9);
    v_answer := a * 10 + b;
    v_title := 'El número del portal';  v_asker := 'farolero';  v_level := 3;
    v_text := format('Soy un número de dos cifras que suman %s. Si invierto mis cifras, aumento en %s. ¿Quién soy?', a + b, 9 * (b - a));
    v_hints := array['La segunda cifra es mayor que la primera.', 'Lo que aumenta es 9 veces la diferencia entre las dos cifras.', format('Las cifras se diferencian en %s y suman %s.', b - a, a + b)];
    v_why := format('Las cifras suman %s y se diferencian en %s / 9 = %s: el número es %s.', a + b, 9 * (b - a), b - a, v_answer);

  when 'precios' then
    a := 5 * private.rand(1, 12);  b := 50 * private.rand(1, 5);
    v_list := string_to_array(private.pick(array['Un cuaderno,una pluma,la pluma,El cuaderno', 'Un farol,una vela,la vela,El farol', 'Un sombrero,una cinta,la cinta,El sombrero', 'Un pastel,una galleta,la galleta,El pastel']), ',');
    v_answer := a;
    v_title := 'Cuentas en la tienda';  v_asker := 'panadero';  v_level := 2;
    v_text := format('%s y %s cuestan %s juntos. %s cuesta %s más que %s. ¿Cuántos céntimos cuesta %s?', v_list[1], v_list[2], private.euros(2 * a + b), v_list[4], private.euros(b), v_list[3], v_list[3]);
    v_hints := array['La primera respuesta que viene a la cabeza suele fallar: compruébala sumando.', 'Quita la diferencia del total.', format('Quedan %s céntimos para dos veces el precio de %s.', 2 * a, v_list[3])];
    v_why := format('Al quitar la diferencia quedan %s céntimos, que son dos veces %s: %s céntimos.', 2 * a, v_list[3], a);

  when 'cubo' then
    n := private.rand(3, 6);  a := private.rand(0, 3);
    v_answer := case a when 3 then 8 when 2 then 12 * (n - 2) when 1 then 6 * (n - 2) * (n - 2) else (n - 2) * (n - 2) * (n - 2) end;
    v_title := 'El cubo de madera';  v_asker := 'elvira';  v_level := case when a = 3 then 2 when n = 3 then 3 else 4 end;
    v_text := format('Un cubo de madera se pinta por fuera y se corta en %s cubitos iguales (%s por arista). ¿Cuántos cubitos tienen exactamente %s?', n * n * n, n,
      case a when 0 then '0 caras pintadas' when 1 then '1 cara pintada' else a || ' caras pintadas' end);
    v_hints := array['Esquinas, aristas, caras e interior: cada zona tiene un número distinto de caras pintadas.',
      case a when 3 then 'Los de 3 caras están en las esquinas.' when 2 then 'Los de 2 caras están en las aristas, sin las esquinas.' when 1 then 'Los de 1 cara están en el centro de las caras del cubo.' else 'Los que no tienen pintura forman otro cubo en el interior.' end,
      case a when 3 then '¿Cuántas esquinas tiene un cubo?' when 2 then format('Hay %s en cada una de las 12 aristas.', n - 2) when 1 then format('Hay %s×%s en cada una de las 6 caras.', n - 2, n - 2) else format('Ese cubo interior es de %s×%s×%s.', n - 2, n - 2, n - 2) end];
    v_why := case a when 3 then 'Son los de las esquinas: 8.' when 2 then format('12 aristas con %s cada una: %s.', n - 2, v_answer)
      when 1 then format('6 caras con %s cada una: %s.', (n - 2) * (n - 2), v_answer) else format('Es el cubo interior de %s por arista: %s.', n - 2, v_answer) end;

  when 'cola' then
    a := private.rand(4, 18);  b := private.rand(4, 18);
    v_word := private.pick(array['Clara', 'Nicolás', 'Irene', 'Simón', 'Berta']);
    v_answer := a + b - 1;
    v_title := 'La cola del teatro';  v_asker := 'bruno';  v_level := 1;
    v_text := format('En una fila, %s ocupa el puesto %s contando por delante y el puesto %s contando por detrás. ¿Cuántas personas hay en la fila?', v_word, a, b);
    v_hints := array[format('Delante de %s hay %s personas.', v_word, a - 1), format('Detrás hay %s.', b - 1), format('No te olvides de contar a %s.', v_word)];
    v_why := format('%s delante, %s detrás y %s: %s.', a - 1, b - 1, v_word, v_answer);

  when 'calendario' then
    v_list := array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
    a := private.rand(0, 6);  n := private.rand(10, 100);
    if n % 7 = 0 then n := n + 1; end if;
    v_answer := v_list[(a + n) % 7 + 1];
    v_title := 'La cita en el almanaque';  v_asker := 'bibliotecaria';  v_type := 'choice';  v_level := 2;
    v_text := format('Si hoy es %s, ¿qué día de la semana será dentro de %s días?', v_list[a + 1], n);
    v_options := to_jsonb(v_answer || private.sample(array_remove(v_list, v_answer), 3));
    v_hints := array['Cada 7 días se repite el mismo día.', format('Divide %s entre 7 y quédate con el resto.', n), format('Avanza solo %s.', case n % 7 when 1 then '1 día' else n % 7 || ' días' end)];
    v_why := format('%s = 7 × %s + %s: basta con avanzar %s desde el %s.', n, n / 7, n % 7, case n % 7 when 1 then '1 día' else n % 7 || ' días' end, v_list[a + 1]);

  when 'testigos' then
    v_data := private.generate_witnesses();
    v_answer := v_data ->> 'answer';
    v_title := 'Tres testigos';  v_asker := 'alcaldesa';  v_type := 'choice';  v_level := 4;
    v_text := (v_data ->> 'lines') || 'Quien miente dice siempre algo falso. ¿Quién dice la verdad?';
    v_options := v_data -> 'options';
    v_hints := array['Supón que alguien dice la verdad y mira si todo encaja.', 'Si llegas a una contradicción, esa persona miente.',
      format('%s %s.', v_data ->> 'first', case when strpos(v_answer, v_data ->> 'first') > 0 or v_answer = 'Los tres' then 'dice la verdad' else 'miente' end)];
    v_why := format('Es la única combinación sin contradicciones: %s.', v_answer);

  when 'farolas' then
    v_title := 'Apagón en el paseo';  v_asker := 'farolero';  v_type := 'interactive';  v_kind := 'lightsOut';  v_level := 4;
    v_text := 'Al pulsar una farola cambian ella y sus vecinas de arriba, abajo, izquierda y derecha. Apágalas todas.';
    v_hints := array['El orden da igual y pulsar dos veces la misma es como no pulsarla.', 'Ve por filas: apaga las de arriba pulsando las de debajo.', 'Si la última fila no se apaga, cambia lo que pulsas en la primera.'];
    v_why := 'Basta con elegir bien la primera fila y limpiar hacia abajo.';
    v_answer := '000000000';

  when 'mapa' then
    v_title := 'Un plano hecho pedazos';  v_asker := 'bruno';  v_type := 'interactive';  v_kind := 'slide';  v_level := 4;
    v_text := 'Desliza las piezas hacia el hueco hasta recomponer el mapa. El hueco debe quedar abajo a la derecha.';
    v_hints := array['Completa primero la fila de arriba y no la deshagas.', 'Después coloca la columna izquierda.', 'El orden final es 1-2-3, 4-5-6, 7-8 y el hueco.'];
    v_why := 'El mapa queda en orden: 1-2-3, 4-5-6, 7-8 y el hueco.';
    v_answer := '1,2,3,4,5,6,7,8,0';
  end case;

  return jsonb_build_object('title', v_title, 'type', v_type, 'kind', v_kind, 'difficulty', v_level, 'statement', v_text,
    'options', v_options, 'config', v_config || jsonb_build_object('asker', v_asker), 'hints', to_jsonb(v_hints),
    'explanation', v_why, 'answer', v_answer);
end $$;

-- Genera un enigma y lo guarda en el slot indicado, sin repetir ninguno de la partida.
create function private.add_puzzle(p_game_id uuid, p_slot int, p_template text) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  z jsonb;
begin
  for attempt in 1..20 loop
    z := private.generate_puzzle(p_template);
    exit when not exists (select 1 from public.game_puzzles
      where game_id = p_game_id and statement = z ->> 'statement' and config = z -> 'config');
  end loop;
  insert into public.game_puzzles (game_id, slot, title, type, kind, difficulty, statement, options, config, hints, explanation, answer)
  values (p_game_id, p_slot, z ->> 'title', z ->> 'type', z ->> 'kind', (z ->> 'difficulty')::int, z ->> 'statement',
          nullif(z -> 'options', 'null'), z -> 'config', z -> 'hints', z ->> 'explanation', z ->> 'answer');
  return (z ->> 'difficulty')::int;
end $$;

-- ------------------------------------------------------- respuestas y pistas --

create function private.matches_answer(p_type text, p_raw text, p_accepted text) returns boolean
language sql immutable set search_path = '' as $$
  select private.normalize_answer(p_type, p_raw) <> '' and exists (
    select 1 from unnest(string_to_array(p_accepted, '|')) as option
    where private.normalize_answer(p_type, option) = private.normalize_answer(p_type, p_raw))
$$;

create or replace function private.check_answer(p_puzzle_id int, p_raw text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.matches_answer(p.type, p_raw, s.answer)
    from public.puzzles p join public.puzzle_solutions s on s.puzzle_id = p.id
    where p.id = p_puzzle_id), false)
$$;

-- Compra la pista n (1-3) de un enigma del duelo. Las ya compradas se releen gratis.
create function public.use_duel_hint(p_game_id uuid, p_slot int, p_n int) returns text
language plpgsql security definer set search_path = '' as $$
declare
  g        public.games := private.lock_game(p_game_id);
  v_player int := private.player_of(g, auth.uid());
  v_used   int;
  v_cost   int := case p_n when 3 then 2 else 1 end;
  v_hint   text := (select hints ->> (p_n - 1) from public.game_puzzles where game_id = p_game_id and slot = p_slot);
begin
  if g.status <> 'playing' or v_hint is null or p_n < 1 then raise exception 'hint_not_found'; end if;
  insert into public.game_hints (game_id, player, slot) values (p_game_id, v_player, p_slot) on conflict do nothing;
  select used into v_used from public.game_hints where game_id = p_game_id and player = v_player and slot = p_slot;

  if p_n > v_used + 1 then raise exception 'hint_out_of_order'; end if;
  if p_n = v_used + 1 then
    update public.profiles set candles = candles - v_cost where id = auth.uid() and candles >= v_cost;
    if not found then raise exception 'not_enough_candles'; end if;
    update public.game_hints set used = p_n where game_id = p_game_id and player = v_player and slot = p_slot;
  end if;
  return v_hint;
end $$;

-- --------------------------------------------- crear partida y jugar (v. 003) --

create or replace function public.create_game(p_is_public boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c_size     constant int  := 5;
  c_total    constant int  := c_size * c_size;
  v_user     uuid := private.require_user();
  v_slots    smallint[] := (select array_agg(n order by n) from generate_series(0, c_total - 1) as n);
  v_vals     smallint[] := array_fill(0::smallint, array[c_total]);
  v_order    text[];
  v_owners   smallint[] := array_fill(0::smallint, array[c_total]);
  v_code     text;
  v_id       uuid;
begin
  perform private.leave_waiting_rooms(v_user);

  v_owners[1] := 1;  v_owners[c_total] := 2;

  loop
    select string_agg(substr(c_alphabet, 1 + floor(random() * length(c_alphabet))::int, 1), '')
    into v_code from generate_series(1, 6);

    insert into public.games (code, is_public, host_id, size, owners, vals, merged, puzzle_ids,
                              locks_host, locks_guest)
    values (v_code, coalesce(p_is_public, true), v_user, c_size, v_owners, v_vals,
            array_fill(0::smallint, array[c_total]), v_slots,
            array_fill(0::bigint, array[c_total]), array_fill(0::bigint, array[c_total]))
    on conflict (code) do nothing
    returning id into v_id;
    exit when v_id is not null;   -- si el código ya existía, se prueba otro
  end loop;

  -- Todas las plantillas salen una vez; las casillas que faltan repiten alguna (con otros
  -- datos), menos los dos minijuegos. Después se reparten al azar por el tablero.
  select array_agg(template order by random()) into v_order from (
    select template from unnest(private.duel_templates()) as template
    union all
    (select template from unnest(private.duel_templates()) as template
     where template not in ('farolas', 'mapa') order by random()
     limit c_total - cardinality(private.duel_templates()))) as t;
  for i in 1..c_total loop
    v_vals[i] := private.cell_value(private.add_puzzle(v_id, i - 1, v_order[i]), i - 1, c_size);
  end loop;
  v_vals[1] := 0;  v_vals[c_total] := 0;   -- las casas iniciales
  update public.games set vals = v_vals where id = v_id;

  insert into public.game_heartbeats (game_id, player) values (v_id, 1);
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

create or replace function public.submit_answer(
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
  z         public.game_puzzles;            -- el enigma que se está contestando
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
  select * into z from public.game_puzzles
  where game_id = p_game_id and slot = coalesce(v_extra, g.puzzle_ids[i]);

  if not private.matches_answer(z.type, p_answer, z.answer) then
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
  v_result := v_result || jsonb_build_object('correct', true, 'explanation', z.explanation);

  if v_owner <> 0 and v_extra is null then
    -- Enigma extra: se genera en el momento.
    select max(slot) + 1 into v_extra from public.game_puzzles where game_id = p_game_id;
    perform private.add_puzzle(p_game_id, v_extra,
      private.pick(array_remove(array_remove(private.duel_templates(), 'farolas'), 'mapa')));
    insert into public.game_steals (game_id, player, cell, puzzle_id)
    values (p_game_id, v_player, p_cell, v_extra);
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

-- ----------------------------------------------------------------- permisos --
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_player_of_topic(text) to authenticated;
revoke execute on function public.use_duel_hint(uuid, int, int) from public, anon;
grant execute on function public.use_duel_hint(uuid, int, int) to authenticated;
