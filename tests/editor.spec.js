const { test, expect, useTemml, chooseEngine } = require('./browser');

test('standalone selection, editing state, menus and keyboard', async ({ page }) => {
    await page.goto('/');
    const selector = page.locator('#math-engine');
    const input = page.locator('#latex-input');
    await expect(selector).toHaveValue('mathjax');
    await expect(page.locator('.toolbar-btn svg').first()).toBeVisible();
    await page.click('[data-tab="matrices"]');
    await page.fill('#mb-rows', '3');
    await page.click('[data-delimiter="pmatrix"]');
    await expect(page.locator('#preview > mjx-container > svg')).toBeVisible();
    const source = await input.inputValue();
    for (const engine of ['temml', 'mathjax', 'temml']) {
        await chooseEngine(page, engine);
        await expect(page.locator(engine === 'temml' ? '#preview > math mtable' : '#preview > mjx-container > svg')).toBeVisible();
        await expect(input).toHaveValue(source);
        await expect(page.locator('#mb-rows')).toHaveValue('3');
    }
    await page.reload();
    await expect(selector).toHaveValue('temml');
    const button = page.locator('.toolbar-btn').first();
    await expect(button.locator('math')).toBeVisible();
    await expect(button).toHaveAccessibleName(/.+/);
    await button.press('Enter');
    await page.click('[data-tab="recientes"]');
    await expect(page.locator('#tab-recientes math').first()).toBeVisible();
    await page.click('#language-toggle');
    await page.click('[data-lang="es"]');
    await page.click('#settings-btn');
    await expect(selector).toHaveAccessibleName('Motor de fórmulas (experimental)');
    await page.check('[id="menu-checkbox-chemistry.json"]');
    await page.click('#close-settings-btn');
    await page.click('[data-tab="notacion-quimica"]');
    await expect(page.locator('#tab-notacion-quimica math').first()).toBeVisible();
});

test('native MathML, transient edits, isolated fallback and recovery', async ({ page }) => {
    const requests = [];
    page.on('request', request => {
        if (request.url().includes('/mathjax/')) requests.push(request.url());
    });
    await useTemml(page);
    const input = page.locator('#latex-input');
    // Both edits must precede the debounce even on a busy runner.
    await input.evaluate(field => {
        for (const value of ['\\frac{', '\\frac{1}{2}']) {
            field.value = value;
            field.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });
    await expect(page.locator('#preview math mfrac')).toBeVisible();
    await input.fill('\\ce{H2O}');
    await expect(page.locator('#preview math')).toContainText('H');
    await page.emulateMedia({ forcedColors: 'active' });
    await page.evaluate(() => document.body.style.zoom = '200%');
    await expect(page.locator('#preview math')).toBeVisible();
    expect(requests).toEqual([]);
    for (const latex of ['\\bbox[red]{x}', '\\nicefrac{a}{b}']) {
        await input.fill(latex);
        await expect(page.locator('#preview mjx-assistive-mml math')).toHaveAttribute('data-latex', latex);
        await input.fill('y');
        await expect(page.locator('#preview > math')).toHaveText('y');
    }
    expect(requests.filter(url => url.endsWith('/tex-svg.js'))).toHaveLength(1);
    await input.fill('\\notACommand');
    await expect(page.locator('#preview mtext[mathcolor="red"]')).toHaveText(await input.inputValue());
    await expect(page.locator('#math-engine')).toHaveValue('temml');
});

test('PNG loads MathJax for current source and retains native preview', async ({ page }) => {
    await useTemml(page);
    await page.fill('#latex-input', 'x');
    await page.fill('#latex-input', '12345678901234567890');
    await page.click('#view-image-button');
    const image = page.locator('#modal-message img');
    await expect(image).toHaveAttribute('src', /^data:image\/png/);
    expect(await image.evaluate(img => img.naturalWidth)).toBeGreaterThan(150);
    await expect(page.locator('#preview > math')).toBeVisible();
    await page.click('#modal-buttons button');
    await page.fill('#latex-input', '\\frac{');
    await page.click('#view-image-button');
    await expect(page.locator('#modal-message')).toContainText('No formula to capture.');
});

test('menu editor uses native buttons without fetching MathJax', async ({ page }) => {
    await useTemml(page);
    await page.goto('/menus/editor.html');
    await expect(page.locator('.preview-item math').first()).toBeVisible({ timeout: 15000 });
    expect(await page.locator('script[src*="mathjax"]').count()).toBe(0);
});

for (const engine of ['temml', undefined]) {
    test('TinyMCE host ' + (engine || 'legacy'), async ({ page }) => {
        await page.goto('/tests/host.html');
        await page.evaluate(engine => {
            localStorage.setItem('mathEngine', engine ? 'mathjax' : 'temml');
            window.eXeLearning = { app: { locale: { lang: 'en' } } };
            window.jQuery = () => {};
            window._ = key => key;
            window.tinymce = { activeEditor: {
                settings: { edicuatex_engine: engine, edicuatex_mathjax_url: './js/mathjax/tex-svg.js?host' },
                execCommand(...args) { window.insert = args; },
                windowManager: { close() { window.closedEditor = true; } }
            } };
            document.querySelector('iframe').src = '/?sel=x';
        }, engine);
        const frame = page.frameLocator('iframe');
        await expect(frame.locator('#math-engine')).toBeHidden();
        await expect(frame.locator(engine ? '#preview > math' : '#preview > mjx-container > svg')).toBeVisible();
        await frame.locator('#latex-input').fill('\\bbox[red]{x}');
        await expect(frame.locator('#preview > mjx-container > svg')).toBeVisible();
        await expect(frame.locator('script[src$="?host"]')).toHaveCount(1);
        await frame.locator('#delimiter-selector').selectOption('none');
        await frame.locator('#insert-button').click();
        expect(await page.evaluate(() => [window.insert, window.closedEditor]))
            .toEqual([['mceReplaceContent', false, '\\bbox[red]{x}'], true]);
    });
}

test('postMessage only sends source to an explicit origin', async ({ page, baseURL }) => {
    await page.route('http://host.test/', route => route.fulfill({
        contentType: 'text/html', body: '<!doctype html><title>Host</title>'
    }));
    await page.goto('http://host.test/');
    await page.evaluate(editor => {
        window.addEventListener('message', e => {
            if (e.origin === editor) window.result = e.data;
        });
        const frame = document.createElement('iframe');
        frame.src = editor + '/?pm=1&origin=' + encodeURIComponent(location.origin);
        document.body.append(frame);
    }, baseURL);
    const frame = page.frameLocator('iframe');
    await frame.locator('#latex-input').fill('x<y');
    await frame.locator('#delimiter-selector').selectOption('none');
    await frame.locator('#send-button').click();
    await expect.poll(() => page.evaluate(() => window.result)).toEqual({
        type: 'edicuatex:result', latex: 'x<y', delimiter: 'none', wrapped: 'x<y'
    });
    await page.goto('/?pm=1&origin=*');
    await expect(page.locator('#send-button')).toHaveCount(0);
    await page.evaluate(origin => window.postMessage({ latex: '<script>alert(1)</script>' }, origin), baseURL);
    await expect(page.locator('#latex-input')).toHaveValue('');
});

test('untrusted formulas and menu strings stay inert', async ({ page }) => {
    const attack = '<img src=x onerror="window.injected=true">';
    await page.route('**/menus/base.json', route => route.fulfill({ json: {
        categorias: [{ id: 'test', nombre: attack, elementos: [{ type: 'button', title: attack, latex: attack }] }]
    } }));
    await useTemml(page);
    for (const latex of [attack, '</math><script>window.injected=true</script>',
        '\\href{javascript:alert(1)}{x}', '\\def\\evil{\\evil}\\evil',
        '\\def\\evil{\\href{javascript:alert(1)}{x}}\\evil']) {
        const unsafe = await page.evaluate(async latex => {
            const target = document.querySelector('#preview');
            await mathRenderer.render(latex, target);
            return !!(window.injected || document.querySelector('#preview img,#preview script,.toolbar-btn img,#preview [href^="javascript:"]'));
        }, latex);
        expect(unsafe).toBe(false);
    }
});

test('late fallback and macro definitions cannot affect newer input', async ({ page }) => {
    await useTemml(page);
    const input = page.locator('#latex-input');
    const pending = Promise.withResolvers();
    await page.route('**/tex-svg.js', async route => {
        await pending.promise;
        await route.continue();
    });
    const requested = page.waitForRequest('**/tex-svg.js');
    await input.fill('\\bbox[red]{x}');
    await requested;
    await input.fill('y');
    pending.resolve();
    await page.evaluate(() => mathRenderer.renderToSVG('z').then(() => null));
    await expect(page.locator('#preview > math')).toHaveText('y');
    await chooseEngine(page, 'mathjax');
    await input.fill('\\newcommand{\\myvar}{y}\\myvar');
    await expect(page.locator('#preview mjx-assistive-mml')).toContainText('y');
    await expect(page.locator('#preview mjx-assistive-mml')).toHaveCSS('position', 'absolute');
    await input.fill('\\myvar');
    await expect(page.locator('#preview mtext[mathcolor="red"]')).toHaveText(await input.inputValue());
});

test('blocked preferences default to MathJax', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Denied', 'SecurityError'); }
    }));
    await page.goto('/');
    await expect(page.locator('.toolbar-btn svg').first()).toBeVisible();
    await expect(page.locator('#math-engine')).toHaveValue('mathjax');
});

test('all bundled toolbar categories render without MathJax or clipped buttons', async ({ page }) => {
    const files = require('../menus/menus.json').menus.slice(1).map(({ file }) =>
        ({ id: file, url: './menus/' + file, name: file }));
    await page.addInitScript(files => localStorage.setItem('latexAddedMenus', JSON.stringify(files)), files);
    await useTemml(page);
    const clipped = await page.evaluate(async () => {
        const clipped = [];
        for (const tab of document.querySelectorAll('.tab-btn')) {
            tab.click();
            await new Promise(resolve => requestAnimationFrame(resolve));
            for (const button of document.querySelectorAll('.tab-content.active .toolbar-btn')) {
                const math = button.querySelector('math');
                if (!math || math.getBoundingClientRect().width > button.clientWidth + 1) {
                    clipped.push([tab.dataset.tab, button.dataset.latex]);
                }
            }
        }
        return clipped;
    });
    expect(clipped).toEqual([]);
    await expect(page.locator('script[src*="mathjax"]')).toHaveCount(0);
});

test('unavailable Temml falls back for the session', async ({ page }) => {
    await page.route('**/temml.min.js', route => route.fulfill({
        contentType: 'application/javascript', body: '/* unavailable */'
    }));
    await page.addInitScript(() => localStorage.setItem('mathEngine', 'temml'));
    await page.goto('/');
    await expect(page.locator('.toolbar-btn svg').first()).toBeVisible();
    await expect(page.locator('#math-engine')).toHaveValue('mathjax');
    await page.fill('#latex-input', 'x');
    await expect(page.locator('#preview svg')).toBeVisible();
});
