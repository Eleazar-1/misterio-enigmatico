# Casos compartidos JavaScript ↔ SQL

Estos JSON se ejecutan dos veces: contra `src/logic` (`tests/logic`) y contra las funciones
equivalentes de `supabase/migrations/003_rpc.sql` (`tests/sql`, con Postgres real en WASM).
Si las dos implementaciones se separan, falla un test.
