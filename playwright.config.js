const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: 'tests',
    testMatch: '**/*.spec.js',
    timeout: 60000,
    workers: 3,
    use: {
        baseURL: 'http://127.0.0.1:8173',
        viewport: { width: 1280, height: 900 },
        trace: 'retain-on-failure'
    },
    projects: ['chromium', 'firefox', 'webkit'].map(browserName => ({
        name: browserName, use: { browserName },
        testIgnore: browserName === 'chromium' ? [] : ['**/benchmark.spec.js']
    })),
    webServer: {
        command: 'python3 -m http.server 8173 --bind 127.0.0.1',
        url: 'http://127.0.0.1:8173',
        stderr: 'ignore'
    }
});
