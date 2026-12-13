const { test, expect } = require('./browser');
const { fallback, menus } = require('./formulas');

const entry = '/app/common/exe_math/tex-mml-svg.js';
for (const [mode, engine] of [['legacy', undefined], ['absolute', 'mathjax'], ['static', 'temml'], ['root', 'temml']]) {
    test('packaged editor with eXe assets ' + mode, async ({ page, baseURL }) => {
        const requests = [];
        const failures = [];
        page.on('response', response => {
            if (response.status() >= 400) failures.push(response.url());
        });
        page.on('request', request => requests.push(request.url()));
        const prefix = mode === 'legacy' ? '' : '/dist';
        const url = mode === 'absolute' ? baseURL + prefix + entry : mode === 'static' ? '.' + entry : entry;
        await page.goto('/host.html');
        await page.addScriptTag({ url: '/tiny/tinymce.min.js' });
        await page.evaluate(async ({ engine, url, prefix }) => {
            window.jQuery = () => {};
            window._ = text => text;
            window.eXeLearning = { app: { locale: { lang: 'en' } } };
            localStorage.setItem('mathEngine', engine === 'temml' ? 'mathjax' : 'temml');
            const textarea = document.createElement('textarea');
            document.body.replaceChildren(textarea);
            await tinymce.init({
                target: textarea, skin: 'oxide', content_css: false, plugins: 'edicuatex',
                toolbar: 'edicuatex', menubar: false, branding: false,
                edicuatex_url: prefix + '/app/common/edicuatex/index.html',
                edicuatex_mathjax_url: url, edicuatex_engine: engine
            });
        }, { engine, url, prefix });
        const open = () => page.evaluate(() => tinymce.activeEditor.ui.registry.getAll().buttons.edicuatex.onAction());
        await open();
        const frame = page.frameLocator('iframe[src*="edicuatex"]');
        const input = frame.locator('#latex-input');
        await input.fill('\\mathbb{R}');
        await expect(frame.locator(engine === 'temml' ? '#preview > math' : '#preview svg').first()).toBeVisible();
        if (engine === 'temml') {
            expect(requests.some(url => url.includes('/exe_math/'))).toBe(false);
            if (mode === 'static') {
                await frame.locator('#view-image-button').click();
                await expect(frame.locator('#modal-message img')).toHaveAttribute('src', /^data:image\/png/);
                await frame.locator('#modal-buttons button').click();
                await expect(frame.locator('#preview > math')).toBeVisible();
            }
        }
        await input.fill('\\bbox[red]{x}');
        await expect(frame.locator('#preview mjx-assistive-mml math')).toHaveAttribute('data-latex', '\\bbox[red]{x}');
        await input.evaluate(async (_, formulas) => {
            for (const latex of formulas) await mathRenderer.renderToSVG(latex);
        }, [...fallback, '\\mathbb{R}+\\mathscr{A}', '\\ce{H2O}']);
        if (mode === 'legacy') {
            const rejected = await input.evaluate(async (_, expressions) => {
                const errors = [];
                for (const latex of expressions) {
                    try { await mathRenderer.renderToSVG(latex); }
                    catch (error) { errors.push([latex, error.message]); }
                }
                return errors;
            }, [...menus().keys()]);
            expect(rejected).toEqual([]);
        }
        expect(failures).toEqual([]);
        expect(requests.filter(path => path.endsWith(entry))).toEqual([baseURL + prefix + entry]);
        expect(requests.some(path => path.includes('/svg/dynamic/'))).toBe(true);
        expect(requests.some(path => path.endsWith('/ui/safe.js'))).toBe(true);
        expect(requests.some(path => path.includes('/js/mathjax/'))).toBe(false);

        const latex = 'x<y>z &amp; a\\% + "b"';
        await input.fill(latex);
        await frame.locator('#delimiter-selector').selectOption('parentheses');
        await frame.locator('#insert-button').click();
        await expect(page.locator('iframe[src*="edicuatex"]')).toHaveCount(0);
        const saved = await page.evaluate(() => {
            const editor = tinymce.activeEditor;
            editor.setContent(editor.getContent());
            editor.selection.select(editor.getBody(), true);
            return editor.selection.getContent({ format: 'text' }).trim();
        });
        expect(saved).toBe('\\(' + latex + '\\)');
        await open();
        await expect(input).toHaveValue(latex);
    });
}
