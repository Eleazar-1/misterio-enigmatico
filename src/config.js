/** Configuración pública inyectada por Vite desde .env (o las variables de Vercel). */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
export const isConfigured = SUPABASE_URL !== '' && SUPABASE_ANON_KEY !== '';
