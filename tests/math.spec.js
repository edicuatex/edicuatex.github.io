const { test, expect, useTemml, chooseEngine } = require('./browser');
const { fallback } = require('./formulas');

test('preserve mathematical structure in both engines', async ({ page }) => {
    await useTemml(page);
    for (const engine of ['temml', 'mathjax']) {
        await chooseEngine(page, engine);
        const math = page.locator(engine === 'temml' ? '#preview > math' : '#preview mjx-assistive-mml math');
        const fill = latex => page.fill('#latex-input', latex);
        await fill('\\frac{a}{b}+\\sqrt[3]{x}+y_i^2');
        await expect(math.locator('mfrac > *')).toHaveText(['a', 'b']);
        await expect(math.locator('mroot > *')).toHaveText(['x', '3']);
        await expect(math.locator('msubsup > *')).toHaveText(['y', 'i', '2']);
        await fill('\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}');
        await expect(math.locator('mtr')).toHaveCount(2);
        await expect(math.locator('mtr').first().locator('mtd')).toHaveText(['a', 'b']);
        await expect(math.locator('mtr').last().locator('mtd')).toHaveText(['c', 'd']);
        await fill('\\ce{SO4^2-}');
        await expect(math).toContainText('SO');
        await expect(math.locator('msub,msubsup').first()).toContainText('4');
        await expect(math.locator('msup,msubsup').last()).toContainText('2−');
        await fill('\\left(\\frac{1}{n}\\right)');
        await expect(math.locator('mo')).toHaveText(['(', ')']);
        await fill('x<y>z');
        await expect(math.locator('mo')).toHaveText(['<', '>']);
        await fill(fallback.find(latex => latex.includes('numcases')));
        await expect(page.locator('#preview mjx-assistive-mml mpadded[voffset="1height"]').first()).toBeAttached();
        await fill(fallback.find(latex => latex.includes('\\ref')));
        const rows = page.locator('#preview mjx-assistive-mml mtr, #preview mjx-assistive-mml mlabeledtr');
        await expect(rows.last()).toContainText('y=A');
    }
});

test('native numbering is scoped and script letters and primes keep their glyphs', async ({ page }) => {
    await useTemml(page);
    const equation = '\\begin{equation}x=1\\end{equation}';
    await page.locator('.toolbar-btn').first().evaluate((button, latex) => mathRenderer.render(latex, button, true), equation);
    const preview = page.locator('#preview');
    for (const source of [equation, '\\begin{align}a&=b\\\\c&=d\\end{align}', equation]) {
        await page.fill('#latex-input', source);
        await expect(preview.locator('.tml-eqn')).toHaveCount(source === equation ? 1 : 2);
        await expect(preview).toHaveCSS('counter-reset', /tmlEqnNo/);
    }
    await page.fill('#latex-input', "\\mathscr{ABC}+\\mathcal{ABC}+f'(x)");
    await expect(preview.locator('.mathscr')).toHaveText(['𝒜', 'ℬ', '𝒞']);
    await expect(preview.locator('.mathscr').first()).toHaveCSS('font-family', /Temml/);
    await expect(preview.locator('.mathcal').first()).toHaveCSS('font-family', /Latin Modern Math/);
    await expect(preview).toContainText('′');
    await expect(preview.locator('math')).toHaveAttribute('display', 'block');
    await expect(page.locator('.toolbar-btn math').nth(1)).not.toHaveAttribute('display', 'block');
});

test('broken storage records do not prevent startup', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('mathEngine', 'unknown');
        localStorage.setItem('latexRecents', '{bad');
        localStorage.setItem('latexAddedMenus', '[null,{},{"url":42}]');
        localStorage.setItem('latexDisabledMenus', '{}');
    });
    await page.goto('/');
    await expect(page.locator('.toolbar-btn svg').first()).toBeVisible();
    await expect(page.locator('#math-engine')).toHaveValue('mathjax');
});

test('untrusted links and styles stay inert through fallback', async ({ page }) => {
    await useTemml(page);
    for (const latex of ['\\href{file:///tmp/no}{x}', '\\href{data:text/html,test}{x}',
        '\\href{javascript:alert(1)}{x}', '\\style{background-image:url(https://example.invalid/x)}{x}',
        '\\includegraphics{https://example.invalid/x}']) {
        await page.locator('#preview').evaluate((target, source) => mathRenderer.render(source, target), latex);
        await expect(page.locator('#preview a, #preview [href^="file:"], #preview image, #preview img, #preview [style*="example.invalid"]')).toHaveCount(0);
    }
});

test('obsolete category buttons do not enter MathJax conversion', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('.toolbar-btn svg');
    const rendered = await page.evaluate(async () => {
        const original = MathJax.tex2svgPromise;
        const seen = [];
        MathJax.tex2svgPromise = (...args) => {
            seen.push(args[0]);
            return original(...args);
        };
        document.querySelector('[data-tab="griego"]').click();
        document.querySelector('[data-tab="basico"]').click();
        const active = [...document.querySelectorAll('.tab-content.active .toolbar-btn')];
        await mathRenderer.renderToSVG('z');
        return { seen, expected: [...active.map(b => b.dataset.latex), 'z'] };
    });
    expect(rendered.seen).toEqual(rendered.expected);
});

test('long display math remains reachable on a narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await useTemml(page);
    await page.fill('#latex-input', 'a+'.repeat(50) + 'z');
    for (const engine of ['temml', 'mathjax']) {
        await chooseEngine(page, engine);
        await expect(page.locator(engine === 'temml' ? '#preview > math' : '#preview mjx-assistive-mml')).toContainText('z');
        const sizes = await page.locator('#preview').evaluate(element => ({
            width: element.clientWidth, full: element.scrollWidth,
            start: element.firstElementChild.getBoundingClientRect().left - element.getBoundingClientRect().left
        }));
        expect(sizes.width).toBeLessThanOrEqual(360);
        expect(sizes.full).toBeGreaterThan(sizes.width);
        expect(sizes.start).toBeGreaterThanOrEqual(-1);
    }
});

test('MathJax keeps partial input and diagnostics while editing', async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('.toolbar-btn svg');
    const input = page.locator('#latex-input');
    await input.fill('\\frac{a}{b}+\\alph');
    await expect(page.locator('#preview mfrac')).toHaveText('ab');
    await expect(page.locator('#preview mtext[mathcolor="red"]')).toHaveText('\\alph');
    for (const latex of ['\\frac{a}', '}', '\\text{\\le}']) {
        await input.fill(latex);
        await expect(page.locator('#preview merror')).toContainText(/.+/);
        await expect(input).toHaveValue(latex);
    }
    await expect(page.locator('#preview merror')).toContainText('only supported in math mode');
    await input.fill('\\alpha');
    await expect(page.locator('#preview mi')).toHaveText('α');
});

test('continued fraction keeps mobile padding', async ({ page }) => {
    await useTemml(page);
    for (const engine of ['temml', 'mathjax']) {
        if (engine === 'mathjax') await chooseEngine(page, engine);
        const formula = page.locator('.toolbar-btn[data-recent-key*="cfrac"] ' + (engine === 'temml' ? 'math' : 'svg'));
        await expect(formula).toBeVisible();
        for (const width of [320, 340, 360, 375, 390, 412, 430]) {
            await page.setViewportSize({ width, height: 740 });
            const gaps = await formula.evaluate(el => {
                const b = el.closest('button').getBoundingClientRect();
                const f = el.getBoundingClientRect();
                return [f.left-b.left-12,b.right-f.right-12,f.top-b.top-17,b.bottom-f.bottom-17];
            });
            expect(Math.min(...gaps), String(gaps)).toBeGreaterThanOrEqual(-1);
        }
    }
});
