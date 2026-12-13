const { test, expect, useTemml } = require('./browser');
const { menus, visual, advanced, fallback, unsupported } = require('./formulas');
const fs = require('node:fs');

test('independent parsers', async ({ page, browserName }) => {
    const expressions = menus();
    await useTemml(page);
    const results = await page.evaluate(async formulas => {
        const rows = [];
        for (const latex of formulas) {
            let native = false, svg = false;
            const errors = {};
            try {
                const span = document.createElement('span');
                temml.render(latex, span, { displayMode: true, throwOnError: true, trust: false });
                native = !!span.querySelector('math') && !span.querySelector('merror,.temml-error,.tml-ref');
            } catch (error) { errors.temml = error.message; }
            try {
                const node = await mathRenderer.renderToSVG(latex);
                svg = !!node.querySelector('svg');
            } catch (error) { errors.mathjax = error.message; }
            rows.push({ latex, native, svg, errors });
        }
        return rows;
    }, [...expressions.keys(), ...visual, ...advanced, ...fallback, ...unsupported]);
    const menu = results.slice(0, expressions.size);
    const failures = menu.filter(row => !row.native || !row.svg)
        .map(row => ({ ...row, sources: expressions.get(row.latex) }));
    const fixtures = results.slice(menu.length);
    const unexpected = fixtures.filter(row => {
        const supported = !unsupported.includes(row.latex);
        const direct = supported && !fallback.includes(row.latex);
        return row.native !== direct || row.svg !== supported;
    });
    const report = {
        visualLimitations: ['Nested radical overline', 'Array first cell with hline', 'cancelto arrow'],
        templatesOnly: [...expressions.values()].filter(items => items.every(item => item.template)).length,
        untranslated: [...expressions.values()].filter(items => items.some(item => !item.language)).length,
        version: await page.evaluate(() => temml.version),
        total: [...expressions.values()].flat().length,
        distinct: menu.length,
        chemistry: menu.filter(row => /\\(ce|pu)\{/.test(row.latex)).length,
        direct: menu.filter(row => row.native).length,
        fallback: menu.filter(row => !row.native && row.svg).length,
        neither: menu.filter(row => !row.native && !row.svg).length,
        improvements: unexpected.filter(row =>
            (row.native && fallback.includes(row.latex)) ||
            ((row.native || row.svg) && unsupported.includes(row.latex))),
        failures, fixtures, unexpected
    };
    fs.mkdirSync('reports', { recursive: true });
    fs.writeFileSync('reports/compatibility-' + browserName + '.json', JSON.stringify(report, null, 2));
    expect(failures).toEqual([]);
    expect(report.improvements, 'New support detected. Verify output and update the fixture classification.').toEqual([]);
    expect(unexpected).toEqual([]);

    // Exercise routing separately so fallback cannot hide parser regressions.
    for (const latex of [...fallback, ...unsupported, ...advanced]) {
        const output = await page.evaluate(async latex => {
            const target = document.querySelector('#preview');
            await mathRenderer.render(latex, target, true);
            if (target.querySelector('merror, [data-mjx-error], mtext[mathcolor="red"]')) return 'Syntax error';
            return target.firstElementChild?.localName || target.textContent;
        }, latex);
        expect(output, latex).toBe(unsupported.includes(latex) ? 'Syntax error'
            : fallback.includes(latex) ? 'mjx-container' : 'math');
    }
});
