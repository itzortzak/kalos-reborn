import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  timeout: 60000,
  expect: { timeout: 20000 },
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:8765', viewport: {width:1280,height:900}, acceptDownloads:true },
  projects: ['chromium','firefox','webkit'].map(browserName=>({name:browserName,use:{browserName}})),
  webServer: {command:'python3 -m http.server 8765 --bind 127.0.0.1',url:'http://127.0.0.1:8765',reuseExistingServer:false,timeout:20000}
});
