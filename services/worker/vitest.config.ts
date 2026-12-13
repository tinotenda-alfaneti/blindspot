import { defineProject } from 'vitest/config';

// Runs after the other projects: its integration test shares the test database with the API's.
export default defineProject({
  test: { name: 'worker', environment: 'node', sequence: { groupOrder: 1 } },
});
