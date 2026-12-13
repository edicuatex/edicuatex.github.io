const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

test('cold sessions and warm conversions', async ({ browser, baseURL }) => {
    const results = {};
    for (const engine of ['mathjax', 'temml']) {
        const samples = [];
        for (let i = 0; i < 7; i++) {
            const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => {
                if (message.type() === 'error') errors.push(message.text());
            });
            await page.route('**/*', route => route.request().url().startsWith(baseURL + '/')
                ? route.continue() : route.abort());
            await page.addInitScript(value => localStorage.setItem('mathEngine', value), engine);
            await page.goto(baseURL + '/?sel=x', { waitUntil: 'domcontentloaded' });
            const selector = engine === 'temml' ? ':scope > math' : ':scope > mjx-container > svg';
            await page.waitForFunction(selector => {
                const buttons = [...document.querySelectorAll('.toolbar-btn')];
                return buttons.length && buttons.every(b => b.querySelector(selector)) &&
                    !!document.querySelector('#preview').querySelector(selector);
            }, selector, { polling: 5 });
            samples.push(await page.evaluate(async selector => {
                const ready = performance.now();
                const target = document.querySelector('#preview');
                const menu = [...document.querySelectorAll('.toolbar-btn')];
                const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
                async function presented() {
                    await document.fonts.ready;
                    await frame();
                    await frame();
                }
                function verify(element) {
                    const box = element.querySelector(selector)?.getBoundingClientRect();
                    if (!box?.width || !box.height || element.querySelector('merror,.temml-error')) {
                        throw new Error('Missing or invalid output');
                    }
                }
                await presented();
                const coldFrames = performance.now();
                [target, ...menu].forEach(verify);
                const assets = performance.getEntriesByType('resource')
                    .filter(item => /\/js\/(temml|mathjax)\//.test(item.name));
                const js = assets.filter(item => item.name.endsWith('.js'));
                const render = n => mathRenderer.render('\\frac{' + n + '}{x}', target, true);
                const start = performance.now();
                for (let n = 1; n <= 100; n++) await render(n);
                const previews = performance.now() - start;
                verify(target);
                const before = performance.now();
                await Promise.all(menu.map(b => mathRenderer.render(b.dataset.latex, b)));
                const toolbar = performance.now() - before;
                menu.forEach(verify);
                await presented();
                const layoutStart = performance.now();
                for (let n = 1; n <= 100; n++) {
                    await render(n);
                    verify(target); // Forces style and layout for every update.
                }
                const layout = performance.now() - layoutStart;
                await presented();
                return { ready, coldFrames, previews, toolbar, layout,
                    layoutFrames: performance.now() - layoutStart, buttons: menu.length, requests: assets.length,
                    jsBytes: js.reduce((sum, item) => sum + item.encodedBodySize, 0),
                    transfer: assets.reduce((sum, item) => sum + item.transferSize, 0) };
            }, selector));
            expect(errors).toEqual([]);
            await page.close();
        }
        results[engine] = Object.fromEntries(Object.keys(samples[0]).map(key => {
            const values = samples.map(sample => sample[key]).sort((a, b) => a - b);
            return [key, { median: +values[3].toFixed(2), min: +values[0].toFixed(2), max: +values[6].toFixed(2) }];
        }));
    }
    expect(results.temml.jsBytes.median).toBeGreaterThan(0);
    expect(results.mathjax.buttons.median).toBe(results.temml.buttons.median);
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync('reports/benchmark.json', JSON.stringify({ browser: browser.version(), results }, null, 2));
    console.log(results);
});
