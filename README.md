# Misterio Enigmático

Juego web multijugador de enigmas de lógica. En **Duelo de Ingenio**, dos detectives conquistan a la vez un mapa de 5×5 casillas con números: cada casilla esconde un enigma y se la queda quien lo resuelva primero. En **El Cuaderno de Casos** se juega en solitario con 50 enigmas repartidos en 5 capítulos.

- **Juego:** <https://misterio-enigmatico.vercel.app>
- **Repositorio:** <https://github.com/Eleazar-1/misterio-enigmatico>

| Portada | Duelo en el móvil | Enigma |
|---|---|---|
| ![Portada](docs/capturas/portada.png) | ![Duelo](docs/capturas/duelo-movil.png) | ![Enigma](docs/capturas/enigma.png) |

![Duelo en escritorio](docs/capturas/duelo-escritorio.png)

## Índice

1. [Arquitectura](#1-arquitectura)
2. [Base de datos: cómo se guarda una partida](#2-base-de-datos-cómo-se-guarda-una-partida)
3. [Reglas del juego](#3-reglas-del-juego)
4. [Tests](#4-tests)
5. [CI/CD](#5-cicd)
6. [Instalación](#6-instalación)
7. [Despliegue](#7-despliegue)
8. [Rendimiento y límites](#8-rendimiento-y-límites)
9. [Créditos](#9-créditos)

## 1. Arquitectura

JavaScript vanilla (módulos ES) con Vite, y Supabase como backend. **No se usa el SDK de Supabase**: toda la comunicación está escrita a mano en `src/api` (ESLint prohíbe importar `@supabase/*`).

```mermaid
flowchart LR
  subgraph Navegador
    UI[src/ui<br/>vistas DOM] --> LOGIC[src/logic<br/>reglas puras]
    UI --> API[src/api]
  end
  API -- "fetch /auth/v1" --> AUTH[Supabase Auth]
  API -- "fetch /rest/v1 (lecturas)" --> DB[(Postgres + RLS)]
  API -- "fetch /rest/v1/rpc (jugadas)" --> RPC[Funciones SQL]
  RPC --> DB
  RPC -- "realtime.send(diff)" --> RT[Supabase Realtime]
  RT <-- "WebSocket, protocolo Phoenix" --> API
```

| Carpeta | Contenido |
|---|---|
| `src/logic` | Tablero, reglas, puntuación y validadores de los minijuegos. Funciones puras, sin DOM ni red. |
| `src/api` | `http.js` (cabeceras, errores, renovación del token), `auth.js`, `db.js`, `rpc.js`, `realtime.js` (cliente Phoenix). |
| `src/ui` | Vistas, componentes, ilustraciones SVG y estilos. |
| `supabase/migrations` | Esquema, seguridad, funciones, enigmas y soluciones. |
| `tests` | Espejo de lo anterior, más las pruebas del SQL. |
| `scripts` | Generador del seed, emulador local de Supabase y prueba de carga. |

**El servidor manda.** El cliente nunca decide si una respuesta es correcta ni escribe en la tabla de partidas: llama a una función SQL, que comprueba todo y avisa a los dos jugadores.

### Cliente de tiempo real

`src/api/realtime.js` implementa sobre el `WebSocket` nativo: `phx_join`, `phx_leave`, `heartbeat` cada 25 s, `ref` incremental, `broadcast`, `postgres_changes`, `presence` y renovación del token de cada canal. Si un latido no recibe respuesta, la conexión se da por muerta. La reconexión espera 1, 2, 4… hasta 30 s, con una parte aleatoria para que toda una clase no reconecte a la vez, y después se une de nuevo a todos los canales.

| Canal | Uso |
|---|---|
| `game:<id>` (privado) | Eventos `cell`, `lock`, `state` y `chat_emote`, y *presence* para detectar desconexiones. |
| `lobby` | `postgres_changes` sobre `games` para la lista de salas en espera. |

## 2. Base de datos: cómo se guarda una partida

### Tablas

| Tabla | Para qué sirve |
|---|---|
| `profiles` | Nombre, puntos, velas y enigmas resueltos. Se crea con un trigger al registrarse. |
| `puzzles` | Enunciado, opciones, configuración, pistas y explicación de los 50 enigmas del modo de un jugador. |
| `game_puzzles` | Enigmas generados para cada duelo, con su solución. Los jugadores solo ven el enunciado, y cuando la partida ya ha empezado. |
| `game_hints` | Pistas compradas por cada jugador en un duelo. |
| `puzzle_solutions` | Respuestas válidas. Nadie puede leerla desde la API. |
| `solo_progress` | Progreso de cada jugador en solitario. |
| **`games`** | **Una fila por partida, con el tablero entero.** |
| `game_steals` | Enigma extra de un robo a medias. |
| `game_heartbeats` | Último latido de cada jugador. Está aparte para no reescribir `games`. |
| `game_moves` | Histórico de jugadas. |

### El tablero: arrays paralelos

El tablero es una matriz **aplanada**: la casilla `(fila, col)` está en el índice `fila * size + col` (en Postgres, `+1`, porque sus arrays empiezan en 1). En vez de guardar un JSON con 25 objetos, hay un array por propiedad:

```text
                 casilla 0   1   2   3 …  24
owners  smallint[]       1   1   0   0     2     dueño: 0 libre, 1 anfitrión, 2 invitado
vals    smallint[]       0  30  20  40     0     número de la casilla
merged  smallint[]       0   0   0   0     0     0, o n si pertenece al bloque 2×2 que empieza en n-1
puzzle_ids smallint[]    0   1   2   3    24     enigma escondido (slot en game_puzzles)
locks_host / locks_guest bigint[]                bloqueo tras fallar (epoch en ms)
version int                                      sube 1 con cada cambio del tablero
```

Ventajas frente a un JSON o a 25 filas por partida:

- **Compacto:** un `smallint` ocupa 2 bytes; un tablero, unos cientos.
- **Modificable por partes:** `owners[i] = p` cambia una sola casilla, sin que el cliente tenga que enviar ni leer las otras 24.
- **Igual en los dos lados:** el navegador usa `Int8Array`/`Int16Array` con los mismos índices, así que las reglas se escriben igual.

(Internamente, Postgres guarda siempre una versión nueva de la fila; lo que es parcial es la operación y lo que viaja por la red.)

### La conquista es atómica

```sql
UPDATE games SET owners[i] = v_player, version = version + 1
WHERE id = p_game_id AND owners[i] = v_owner AND status = 'playing'
RETURNING owners, version;
```

Antes, la función bloquea la fila con `SELECT … FOR UPDATE`, de modo que las jugadas de los dos se procesan una detrás de otra. Si ambos aciertan a la vez, el segundo encuentra la casilla ocupada y recibe «el rival se te ha adelantado».

### Solo viaja el cambio

Tras cada conquista, la base de datos emite un *diff* de unos 60 bytes:

```json
{ "v": 8, "idx": 6, "owner": 1, "val": 60, "b": 0 }
```

`b` es la esquina del bloque que se ha fusionado (o `null`). El cliente lo aplica con `applyDiff()` según la versión:

| Versión recibida | Qué hace el cliente |
|---|---|
| La siguiente a la suya | Aplica el cambio. |
| Igual o anterior | Lo ignora: ya lo tenía. |
| Falta alguna en medio | Pide el estado completo con un GET. |

Al recargar la página o recuperar la conexión también se pide el estado completo, por lo que no se puede quedar desincronizado.

### Seguridad

- **RLS** en todas las tablas, y permisos por columna: `hints` y `explanation` no se pueden leer, porque desvelarían la solución. Las pistas llegan al comprarlas y la explicación, al acertar.
- **Nadie puede hacer `UPDATE` de una partida ni de sus puntos.** Solo lo hacen las funciones `SECURITY DEFINER`, que comprueban `auth.uid()`.
- Una partida en curso solo la ven sus dos jugadores, y su canal es privado. Los clientes solo pueden anunciar presencia en él, así que no pueden falsificar un diff.
- Ganar por abandono exige que el servidor lleve 30 s sin recibir latidos del rival.

**Límite conocido:** en los enigmas interactivos el cliente envía el estado final y el servidor lo compara con los válidos, pero no revisa cada movimiento. Alguien con conocimientos técnicos podría enviar ese estado sin jugar. Además, las soluciones de los 50 enigmas del modo de un jugador están en `005_seed_solutions.sql`: si el repositorio es público, se pueden leer ahí. Las del duelo no, porque se generan en cada partida.

### Funciones

| Función | Qué hace |
|---|---|
| `create_game`, `join_game`, `set_ready`, `start_game`, `leave_game` | Ciclo de vida de la sala. |
| `submit_answer` | La jugada: comprueba, conquista, fusiona, puntúa y emite el diff. |
| `finish_if_expired` | Cierra la partida al acabar el tiempo. Es idempotente: pueden llamarla los dos. |
| `ping_game`, `claim_abandonment` | Latido y victoria por abandono del rival. |
| `submit_solo_answer`, `use_hint`, `use_duel_hint` | Modo solitario y compra de pistas. |
| `send_emote`, `server_time` | Frases rápidas y hora del servidor, para corregir el reloj del móvil. |

## 3. Reglas del juego

### Duelo de Ingenio (2 jugadores)

- Tablero 5×5. Cada jugador empieza en una esquina y los dos juegan **a la vez** durante los minutos que elija quien crea la sala, de 1 a 20 (6 por defecto).
- Solo se pueden atacar casillas que toquen en horizontal o vertical el territorio propio.
- **Valor** de una casilla: dificultad × 10, más 10 en el anillo interior y más 30 en el centro (de 10 a 80).
- **Acertar** conquista la casilla. **Fallar** la bloquea 15 segundos, solo para quien falla.
- **Fusión:** cuatro casillas propias en cuadrado se fusionan, valen el doble y ya no se pueden robar. Cada casilla se fusiona una sola vez; si hay varios bloques posibles, se elige el de mayor valor.
- **Robo:** para quitar una casilla rival hay que resolver su enigma y otro extra. Las casas iniciales no se pueden robar.
- **Enigmas nuevos en cada partida:** no son los 50 del modo de un jugador (ver abajo).
- **Final:** tablero lleno o tiempo agotado. Gana quien suma más puntos y, si hay empate, quien tiene más casillas.
- **Ranking:** victoria +30, empate +20, derrota +10, abandono 0.

#### Cómo se generan los enigmas

Al crear la sala, el servidor (`006_duel_generator.sql`) rellena **21 plantillas** con datos al azar y calcula la solución: series, campanadas, trenes, edades, velocidades, caminos, monedas, mensajes cifrados, códigos con pistas, testigos que mienten, calendarios… Cada plantilla sale al menos una vez por tablero, ningún enigma se repite dentro de una partida y los extra de los robos se crean en el momento.

- En los **códigos** se añaden pistas hasta que solo queda una solución posible de las 720.
- En los **testigos** se comprueban las 8 combinaciones y solo se acepta si hay una sin contradicciones.
- Las farolas y el mapa deslizante se mezclan en el navegador, de forma distinta cada vez.

Entre partidas puede coincidir algún enigma suelto, porque algunas plantillas tienen pocas variantes (por ejemplo, 8 números de invitados).

### El Cuaderno de Casos (1 jugador)

- Cada capítulo se abre al resolver 7 de los 10 enigmas del anterior.
- Cada fallo resta un 10 % de los puntos, hasta un mínimo del 40 %.
- **Lápiz:** en los dos modos se puede dibujar encima de cualquier enigma, con tres tintas, goma y deshacer. El dibujo se conserva al cerrar y volver a abrir el enigma, pero no al recargar la página, y no se envía al servidor.
- Las pistas cuestan 1, 1 y 2 velas. Acertar a la primera da 2 velas.
- Resolver el río o la torre con el mínimo de movimientos da 10 puntos extra.

### Decisiones que completan el enunciado

- **Las esquinas iniciales no se pueden robar.** Sin esto, se podría dejar al rival sin territorio y sin jugadas.
- **Enigma 30:** la estrella dentro del círculo lleva además los radios. Sin ellos también se puede dibujar de un trazo y habría dos respuestas correctas.
- **Salas abandonadas:** una sala desaparece de la lista si su anfitrión lleva 45 s sin dar señales.

## 4. Tests

```bash
npm test                # todos los tests
npm run test:coverage   # con cobertura; falla si baja del 100 %
```

![Resultado de los tests](docs/capturas/tests-cobertura.png)

- **Lógica** (`tests/logic`): bordes, esquinas, bloques solapados, robos, empates y bloqueos. El reloj y el azar se pasan como parámetros, así que no hay esperas ni resultados aleatorios.
- **Comunicación** (`tests/api`): `fetch` se sustituye por `vi.fn` y `WebSocket` por una clase falsa que guarda lo enviado y simula al servidor. Con `vi.useFakeTimers` se prueban latidos, caducidades y reconexiones.
- **SQL** (`tests/sql`): las migraciones reales se ejecutan en [PGlite](https://pglite.dev), un Postgres compilado a WebAssembly. Se juegan partidas enteras y se comprueba que los permisos bloquean lo que deben.
- **Enigmas** (`tests/puzzles`): cálculo o fuerza bruta de las soluciones. Por ejemplo, se prueban los códigos del 000 al 999 para confirmar que el único válido es 938.
- **Generador** (`tests/sql/generator.test.js`): se crean 60 enigmas de cada plantilla, 1260 en total, y un resolutor aparte (`scripts/local/duelSolver.js`) los resuelve leyendo solo el enunciado. Su respuesta tiene que coincidir con la del servidor.

**JavaScript y SQL comparten casos.** Las reglas existen en los dos lenguajes, y los JSON de `tests/fixtures` se ejecutan contra ambos: si una versión cambia y la otra no, falla un test.

La interfaz (`src/ui`) y el router quedan fuera de la cobertura.

## 5. CI/CD

1. **Husky** (`.husky/pre-push`) ejecuta `npm run test:coverage` y bloquea el `git push` si algo falla.
2. **GitHub Actions** (`.github/workflows/ci.yml`): el trabajo `test` pasa el linter, los tests y la compilación. El trabajo `deploy` depende de él (`needs: test`) y solo se ejecuta en `main`.
3. **Vercel** tiene desactivado el despliegue automático por Git (`vercel.json`), de modo que no hay otro camino a producción.

## 6. Instalación

Hace falta Node 20.19 o superior.

```bash
npm install
cp .env.example .env
```

### Opción A: sin cuenta de Supabase

El emulador local ejecuta las migraciones reales e imita Auth, REST y Realtime. Guarda usuarios, puntos y partidas en `.supabase-local`, así que siguen ahí al reiniciar. Para empezar de cero: `npm run supabase:local -- --reset`.

```bash
npm run supabase:local   # en una terminal
npm run dev              # en otra
```

En `.env`:

```ini
VITE_SUPABASE_URL=http://localhost:54321
VITE_SUPABASE_ANON_KEY=local
```

### Opción B: con un proyecto de Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Aplica las migraciones. En **SQL Editor**, pega y ejecuta en orden todos los archivos de `supabase/migrations`. Con la CLI: `npx supabase init`, `npx supabase link --project-ref <ref>` y `npx supabase db push`.
3. En **Authentication**, desactiva **Confirm email**. Con el correo integrado, Supabase solo envía 2 mensajes por hora.
4. En **Authentication → Rate Limits**, sube el límite de registros e inicios de sesión. Por defecto son 30 cada 5 minutos **por IP**, y toda una clase comparte la misma.
5. Copia en `.env` la URL y la clave pública del proyecto: `publishable` (`sb_publishable_…`) o, en proyectos antiguos, `anon`. No uses nunca una clave `secret` ni `service_role`.

Para cambiar un enigma, edita `supabase/seed/puzzles.json` y ejecuta `npm run seed:build`.

## 7. Despliegue

1. Sube el repositorio a GitHub.
2. Ejecuta `npx vercel link` para crear el proyecto. Los identificadores quedan en `.vercel/project.json`.
3. En Vercel, añade las variables de entorno `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` (Production).
4. En GitHub, **Settings → Secrets and variables → Actions**, añade `VERCEL_TOKEN`, `VERCEL_ORG_ID` y `VERCEL_PROJECT_ID`.
5. Haz `git push` a `main`.

## 8. Rendimiento y límites

```bash
npm run load-test -- 10 15   # 10 partidas simultáneas, 15 jugadas en cada una
```

Crea usuarios de prueba, así que en local conviene lanzarlo contra un emulador aparte que no guarde nada: `PORT=54322 npm run supabase:local -- --memory`, y la prueba con `VITE_SUPABASE_URL=http://localhost:54322`.

El script crea jugadores con sus propios WebSockets y mide cuánto tarda la jugada y cuánto tarda el rival en verla.

| Prueba | Jugada (p50 / p95) | El rival la ve (p50 / p95) | Diffs perdidos |
|---|---|---|---|
| Emulador local, 60 jugadores | 5 / 11 ms | 5 / 10 ms | 0 |
| Proyecto de Supabase | _pendiente de medir_ | _pendiente de medir_ | |

Las cifras locales no incluyen la red: sirven para comprobar que no se pierden mensajes, no para estimar la latencia real. Contra un proyecto real, define `LOAD_TEST_EMAIL_DOMAIN` y ten en cuenta el límite de registros por IP.

Límites del plan gratuito ([Realtime](https://supabase.com/docs/guides/realtime/limits), [informes de Realtime](https://supabase.com/docs/guides/realtime/reports), [Auth](https://supabase.com/docs/guides/auth/rate-limits), consultados en diciembre de 2026):

| Límite | Valor | Cómo se respeta |
|---|---|---|
| Conexiones simultáneas | 200 | Un solo WebSocket por pestaña para todos los canales. |
| Mensajes por segundo | 100 | Solo diffs; como mucho, una respuesta por segundo y jugador. |
| Uniones a canales por segundo | 100 | Reconexión con espera exponencial y aleatoria. |
| Mensajes de presencia por segundo | 20 | Solo se anuncia al entrar y al salir. |
| Tamaño de un broadcast | 256 KB | Un diff ocupa unos 60 bytes. |

Cada conquista se envía a los dos jugadores.

## 9. Créditos

Todos los textos de ambientación, personajes, ilustraciones SVG, efectos de sonido (WebAudio) y la música `villabruma.mp3` (compuesta en `scripts/build-music.js`) son propios.

La música suena en bucle y se quita con el botón de la nota o desde el perfil. Para usar otra pieza solo en tu ordenador, guárdala como `public/musica/local.m4a`: solo se usa con `npm run dev`, y Git la ignora. Los 50 enigmas se basan en problemas clásicos de lógica, redactados para este juego.

Tipografías de Google Fonts, con licencia [SIL OFL 1.1](https://openfontlicense.org): IM Fell English SC, EB Garamond y Old Standard TT.
