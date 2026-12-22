/**
 * Environment settings. Values come from EXPO_PUBLIC_* variables
 * (.env for local, EAS build profiles for test / UAT / prod).
 */
export type AppEnv = 'local' | 'test' | 'uat' | 'prod';

const appEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? 'local') as AppEnv;
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const env = {
  appEnv,
  supabaseUrl,
  supabaseAnonKey,
  /** One-tap test players. Must be asked for by name, so a build with no setting never shows them. */
  testTools: ['local', 'test'].includes(process.env.EXPO_PUBLIC_APP_ENV ?? ''),
  /** No Supabase settings means everything runs on the phone. */
  backend: supabaseUrl && supabaseAnonKey ? ('supabase' as const) : ('device' as const),
};
