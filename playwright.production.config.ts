import { defineConfig } from '@playwright/test';
import config from './playwright.config.ts';

const externalBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseURL || 'http://127.0.0.1:5180';
const siteUrl = externalBaseURL ? process.env.SITE_URL : 'https://scribblr.example/';

export default defineConfig({
  ...config,
  metadata: { serverMode: 'production', siteUrl, indexable: !externalBaseURL },
  webServer: externalBaseURL
    ? undefined
    : {
        command: 'npm run start -- --host 127.0.0.1 --port 5180 --strictPort',
        url: baseURL,
        reuseExistingServer: false,
        env: { SITE_URL: siteUrl!, INDEXING: 'enabled' },
      },
  use: { ...config.use, baseURL },
});
