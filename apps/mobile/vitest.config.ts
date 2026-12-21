import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Runs the app's real Supabase backend in Node, with phone storage kept in memory.
export default defineConfig({
  resolve: { alias: { '@react-native-async-storage/async-storage': fileURLToPath(new URL('./test/memoryStorage.ts', import.meta.url)) } },
  test: { include: ['test/**/*.test.ts'], testTimeout: 20_000, hookTimeout: 60_000 },
});
