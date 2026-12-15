import { randomUUID } from "node:crypto";

import { defineConfig, devices } from "@playwright/test";

const externalURL = process.env.PLAYWRIGHT_BASE_URL;
const localURL = "http://127.0.0.1:3100";
const fixtureURL = "http://127.0.0.1:3101";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["html"], ["list"]],

  use: {
    baseURL: externalURL || localURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },

  webServer: externalURL
    ? undefined
    : [
        { command: "node e2e/supabase.mjs", url: fixtureURL + "/ready" },
        {
          command: "npm run dev -- --hostname 127.0.0.1 --port 3100",
          url: localURL + "/cms/login",
          timeout: 120000,
          env: {
            PLAYWRIGHT_LOCAL: "1",
            NEXT_PUBLIC_SUPABASE_URL: fixtureURL,
            NEXT_PUBLIC_SUPABASE_ANON_KEY: "ghp_local_anon",
            SUPABASE_SERVICE_ROLE_KEY: "ghp_local_service",
            NEXT_PUBLIC_PASSWORD_SALT: "ghp_local",
            JWT_SECRET: randomUUID(),
            RAG_DATA_DIR: ".next/playwright/knowledge",
            RAG_EMBEDDING_BASE_URL: "",
            DEEPSEEK_API_KEY: "",
          },
        },
      ],

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
