const { test, expect } = require('@playwright/test');

test('reopens selected LaTeX containing percent signs without decoding twice', async ({ page }) => {
    await page.goto('/?sel=x%5C%25');
    await expect(page.locator('#latex-input')).toHaveValue('x\\%');
});

test('preserves comparison signs and entities through TinyMCE insertion', async ({ page }) => {
    await page.addInitScript(() => {
        window.eXeLearning = { app: { locale: { lang: 'en' } } };
        window._ = text => text;
        window.jQuery = () => {};
        window.tinymce = { activeEditor: {
            settings: { edicuatex_mathjax_url: '/js/mathjax/tex-svg.js' },
            execCommand(command, ui, value) {
                if (command === 'mceReplaceContent') {
                    window.inserted = new DOMParser().parseFromString(value, 'text/html').body.textContent;
                }
            }
        } };
    });
    await page.goto('/');
    await page.waitForSelector('.toolbar-btn svg');
    await page.fill('#latex-input', 'x<y>z &amp; a\\%');
    await page.click('#insert-button');
    const content = await page.evaluate(() => window.inserted);
    expect(content).toBe('\\(x<y>z &amp; a\\%\\)');
});

test('long formulas scroll inside the preview on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto('/');
    await page.locator('#latex-input').fill('a+'.repeat(50) + 'z');
    await expect(page.locator('#preview svg')).toBeVisible();
    await page.locator('.preview-container').screenshot({ path: test.info().outputPath('mobile.png') });
    const metrics = await page.evaluate(() => {
        const preview = document.querySelector('#preview');
        return { body: document.documentElement.scrollWidth, panel: document.querySelector('.panel').getBoundingClientRect().width,
            previewScroll: preview.scrollWidth, previewClient: preview.clientWidth };
    });
    expect(metrics.body).toBeLessThanOrEqual(360);
    expect(metrics.previewScroll).toBeGreaterThan(metrics.previewClient);
    expect(metrics.panel).toBeLessThanOrEqual(360);
});

test('corrupt saved lists are ignored without preventing editor startup', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('latexRecents', '{bad');
        localStorage.setItem('latexAddedMenus', '[null,{}, {"id":"x","url":42}]');
        localStorage.setItem('latexDisabledMenus', '{}');
    });
    await page.goto('/');
    await expect(page.locator('.toolbar-btn').first()).toBeVisible();
});
