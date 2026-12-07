import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/live',
  timeout: 300000,
  expect: { timeout: 240000 },
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { browserName:'chromium', baseURL:'http://127.0.0.1:8765', viewport:{width:1280,height:900} },
  webServer: {command:'python3 -m http.server 8765 --bind 127.0.0.1',url:'http://127.0.0.1:8765',reuseExistingServer:false,timeout:20000}
});
