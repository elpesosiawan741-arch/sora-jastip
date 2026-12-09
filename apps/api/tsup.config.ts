import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/scripts/seed.ts', 'src/scripts/set-role.ts', 'src/scripts/backup-check.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // bundle the workspace package (it ships TypeScript source)
  noExternal: ['@sora/shared'],
});
