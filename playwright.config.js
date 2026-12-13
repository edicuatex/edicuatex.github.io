const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    use: { browserName: 'chromium', headless: true, baseURL: 'http://127.0.0.1:4173' },
    webServer: {
        cwd: process.env.EDITOR_ROOT,
        command: 'python3 -m http.server 4173 --bind 127.0.0.1',
        stderr: 'ignore',
        url: 'http://127.0.0.1:4173'
    }
});
