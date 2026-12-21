import { env } from '../config/env';
import { DeviceBackend } from './local/deviceBackend';
import { SupabaseBackend } from './supabase/supabaseBackend';
import type { Backend } from './types';

export * from './types';

/** The one place that decides which backend the app uses. */
export const backend: Backend =
  env.backend === 'supabase' ? new SupabaseBackend(env.supabaseUrl, env.supabaseAnonKey) : new DeviceBackend();
