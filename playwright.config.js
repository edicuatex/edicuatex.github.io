const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: 'tests',
    testIgnore: [
        ...(process.env.PACK_WEB ? [] : ['**/distribution.spec.js']),
        ...(process.env.EXE_WEB ? [] : ['**/exe-assets.spec.js']),
        ...(process.env.BENCHMARK ? [] : ['**/benchmark.spec.js'])
    ],
    testMatch: '**/*.spec.js',
    updateSnapshots: 'none',
    timeout: 60000,
    workers: 3,
    use: {
        baseURL: 'http://127.0.0.1:8173',
        viewport: { width: 1280, height: 900 },
        trace: 'retain-on-failure'
    },
    projects: ['chromium', 'firefox', 'webkit'].map(browserName => ({
        name: browserName, use: { browserName }
    })),
    webServer: {
        cwd: process.env.PACK_ROOT || process.env.EXE_WEB,
        command: 'python3 -m http.server 8173 --bind 127.0.0.1',
        url: 'http://127.0.0.1:8173',
        stderr: 'ignore'
    }
});
