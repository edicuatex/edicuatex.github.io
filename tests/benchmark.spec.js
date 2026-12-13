const { test, expect } = require('./browser');
const fs = require('node:fs');

test('cold sessions and warm conversions', async ({ browser, baseURL }) => {
    const results = {};
    for (const engine of ['mathjax', 'temml']) {
        const samples = [];
        for (let i = 0; i < 7; i++) {
            const page = await browser.newPage();
            await page.route('**/*', route => route.request().url().startsWith(baseURL + '/')
                ? route.continue() : route.abort());
            await page.addInitScript(value => localStorage.setItem('mathEngine', value), engine);
            await page.goto(baseURL + '/?sel=x');
            await page.waitForFunction(() => {
                const buttons = [...document.querySelectorAll('.toolbar-btn')];
                return buttons.length && buttons.every(b => b.firstElementChild) &&
                    document.querySelector('#preview').firstElementChild;
            }, null, { polling: 5 });
            samples.push(await page.evaluate(async () => {
                const ready = performance.now();
                const assets = performance.getEntriesByType('resource')
                    .filter(item => /\/js\/(temml|mathjax)\//.test(item.name));
                const js = assets.filter(item => item.name.endsWith('.js'));
                const target = document.querySelector('#preview');
                const start = performance.now();
                for (let n = 1; n <= 100; n++) {
                    await mathRenderer.render('\\frac{' + n + '}{x}', target, true);
                }
                const previews = performance.now() - start;
                const menu = document.querySelectorAll('.toolbar-btn');
                const before = performance.now();
                await Promise.all([...menu].map(b => mathRenderer.render(b.dataset.latex, b)));
                return { ready, previews, menu: performance.now() - before, buttons: menu.length,
                    requests: assets.length, jsBytes: js.reduce((sum, item) => sum + item.encodedBodySize, 0) };
            }));
            await page.close();
        }
        results[engine] = Object.fromEntries(Object.keys(samples[0]).map(key =>
            [key, +samples.map(sample => sample[key]).sort((a, b) => a - b)[3].toFixed(2)]));
    }
    expect(results.temml.jsBytes).toBeGreaterThan(0);
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync('reports/benchmark.json', JSON.stringify({ browser: browser.version(), results }, null, 2));
    console.table(results);
});
