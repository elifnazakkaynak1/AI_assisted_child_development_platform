// @ts-check
import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDbPath = join(tmpdir(), `g3-e2e-${randomUUID()}.db`);

export default defineConfig({
  testDir: './tests',

  use: {
    baseURL: 'http://localhost:5173',
    headless: true,
  },

  webServer: [
    {
      command: 'npm run seed && npm start',
      cwd: './backend',
      port: 3000,
      reuseExistingServer: false,
      env: {
        DB_PATH: testDbPath,
        DOCUMENT_UPLOAD_DIR: `${testDbPath}-uploads`,
        JWT_SECRET: 'jwt_key',
        AI_MODE: 'mock',
        NODE_ENV: 'test',
      },
    },
    {
      command: 'npm run dev',
      cwd: './frontend',
      port: 5173,
      reuseExistingServer: false,
    },
  ],

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
