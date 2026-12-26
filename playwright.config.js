import {defineConfig} from '@playwright/test';

export default defineConfig({
  testDir:'./tests/browser',
  timeout:30000,
  workers:2,
  use:{
    browserName:'chromium',
    channel:process.env.ONEFORM_CHANNEL || undefined,
    baseURL:'http://127.0.0.1:41859/docs/',
    locale:'zh-CN',
    viewport:{width:1280,height:800}
  },
  webServer:{
    command:'node scripts/serve.mjs 41859',
    url:'http://127.0.0.1:41859/docs/',
    reuseExistingServer:false
  }
});
