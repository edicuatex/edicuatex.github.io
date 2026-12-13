const { test: base, expect } = require('@playwright/test');

const test = base.extend({
    page: async ({ page, baseURL }, use) => {
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            // Chromium reports TinyMCE 5's legacy unload listener as a policy violation.
            if (process.env.EXE_WEB && message.location().url.endsWith('/tiny/tinymce.min.js') &&
                message.text() === 'Permissions policy violation: unload is not allowed in this document.') return;
            if (message.type() === 'error') errors.push(message.text());
        });
        await page.route('**/*', async route => {
            const url = route.request().url();
            if (url.startsWith(baseURL + '/') && route.request().resourceType() === 'document') {
                const response = await route.fetch();
                return route.fulfill({ response, headers: {
                    ...response.headers(),
                    'Content-Security-Policy': "default-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:"
                } });
            }
            if (url.startsWith(baseURL + '/') || url.startsWith('blob:')) return route.continue();
            errors.push(url);
            return route.abort();
        });
        await use(page);
        expect(errors).toEqual([]);
    }
});

async function useTemml(page) {
    await page.addInitScript(() => localStorage.setItem('mathEngine', 'temml'));
    await page.goto('/');
    await expect(page.locator('.toolbar-btn math').first()).toBeVisible();
}

async function chooseEngine(page, engine) {
    await page.locator('#settings-btn').press('Enter');
    await page.getByRole('combobox', { name: 'Math renderer (experimental)' }).selectOption(engine);
    await page.locator('#close-settings-btn').click();
    await expect(page.locator('#settings-modal')).toBeHidden();
}

module.exports = { test, expect, useTemml, chooseEngine };
