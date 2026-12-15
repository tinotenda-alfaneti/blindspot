import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    main: 'src/server.ts',
    migrate: 'src/migrate-cli.ts',
  },
  format: 'esm',
  target: 'node22',
  platform: 'node',
  clean: true,
  noExternal: [/^@blindspot\//],
});
