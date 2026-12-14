import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    main: 'src/server.ts',
    migrate: 'src/migrate-cli.ts',
    'puzzles-import': 'src/puzzles-import-cli.ts',
  },
  format: 'esm',
  target: 'node22',
  platform: 'node',
  clean: true,
  noExternal: [/^@chesslab\//],
});
