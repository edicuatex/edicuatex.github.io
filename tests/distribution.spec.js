const { test, expect, chooseEngine } = require('./browser');

test('installed editor runs offline with the packaged capabilities', async ({ page }) => {
    const slim = process.env.PACK_WEB === 'slim';
    const requests = [];
    const errors = [];
    page.on('request', request => {
        if (request.url().includes('/js/temml/')) requests.push(request.url());
    });
    page.on('response', response => {
        if (response.status() >= 400) errors.push(response.url());
    });
    if (slim) await page.addInitScript(() => localStorage.setItem('mathEngine', 'temml'));
    await page.goto('/');
    await page.waitForSelector('.toolbar-btn svg');
    await page.click('[data-tab="griego"]');
    await page.locator('.tab-content.active .toolbar-btn').first().click();
    await expect(page.locator('#preview svg')).toBeVisible();
    await page.click('[data-tab="recientes"]');
    await expect(page.locator('#tab-recientes svg').first()).toBeVisible();
    await page.click('#view-image-button');
    await expect(page.locator('#modal-message img')).toHaveAttribute('src', /^data:image\/png/);
    await page.goto('/menus/editor.html');
    await expect(page.locator('.preview-item svg').first()).toBeVisible();
    await page.goto('/');
    expect(requests).toEqual([]);
    if (slim) {
        await page.click('#settings-btn');
        await expect(page.locator('#renderer-settings')).toBeHidden();
    } else {
        await chooseEngine(page, 'temml');
        await expect(page.locator('.toolbar-btn math').first()).toBeVisible();
        expect(requests.length).toBeGreaterThan(0);
    }
    expect(errors).toEqual([]);
});

for (const engine of [undefined, 'mathjax', 'invalid', 'temml']) {
    test('restricted host ' + engine, async ({ page }) => {
        const downloads = [];
        page.on('request', r => { if (r.url().includes('/temml/')) downloads.push(r.url()); });
        await page.addInitScript(engine => {
            window.eXeLearning = { app: { locale: { lang: 'en' } } };
            window._ = text => text;
            window.jQuery = () => {};
            window.tinymce = { activeEditor: { settings: {
                edicuatex_engine: engine, edicuatex_available_engines: ['mathjax'],
                edicuatex_mathjax_url: '/js/mathjax/tex-svg.js'
            }, execCommand(cmd, ui, value) { window.result = value; } } };
        }, engine);
        await page.goto('/?sel=x');
        await expect(page.locator('#preview svg')).toBeVisible();
        await page.click('#insert-button');
        expect(await page.evaluate(() => window.result)).toBe('x');
        expect(downloads).toEqual([]);
    });
}
