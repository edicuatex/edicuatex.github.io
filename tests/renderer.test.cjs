const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { menus } = require('./formulas');

const source = fs.readFileSync('js/math-renderer.js', 'utf8');

function setup(preference, host, failed = '') {
    const loads = [];
    const context = {
        URL, _: text => text, isInExe: !!host,
        parent: { tinymce: { activeEditor: { settings: host } } },
        editorStorage: { getItem: () => preference },
        document: {
            currentScript: { src: 'http://localhost/js/math-renderer.js' },
            createElement: () => ({}), getElementById: () => null,
            fonts: { load: async () => {} },
            head: { appendChild(node) {
                const file = (node.src || node.href).pathname.split('/').pop();
                loads.push(file);
                node.remove = () => {};
                if (file === failed) node.onerror();
                else node.onload();
            } }
        },
        temml: {
            renderToString() {},
            render(latex, container, options) {
                if (latex === 'unsupported') throw new Error();
                container.querySelector = selector => selector === 'math' || latex === 'error markup';
                container.childNodes = [{ latex, options }];
            }
        },
        startMathJax: async () => {
            loads.push('mathjax');
            if (failed === 'mathjax') throw new Error();
        },
        MathJax: { texReset() {}, tex2mml() {}, tex2svgPromise: async latex => ({
            svg: latex, querySelector: selector => selector === 'svg'
        }) }
    };
    const renderer = vm.runInNewContext(source + '\nmathRenderer', context);
    const target = { replaceChildren(node) { this.node = node; } };
    return { renderer, target, context, loads };
}

test('standalone defaults and host precedence', () => {
    for (const [pref, host, expected] of [
        [null, null, 'mathjax'], ['invalid', null, 'mathjax'], ['temml', null, 'temml'],
        ['temml', {}, 'mathjax'], ['temml', { edicuatex_engine: 'mathjax' }, 'mathjax'],
        ['mathjax', { edicuatex_engine: 'temml' }, 'temml']
    ]) assert.equal(setup(pref, host).context.selectedEngine(), expected);
});

test('one initialization per engine, original text, safe options and SVG export', async () => {
    const { renderer, loads, target } = setup('temml');
    const latex = 'x<y & z>2';
    await Promise.all([renderer.render('x', target), renderer.render(latex, target)]);
    assert.deepEqual(loads, ['Temml-Latin-Modern.css', 'temml.min.js', 'mhchem.min.js']);
    assert.equal(target.node.latex, latex);
    assert.equal(target.node.options.trust, false);
    await Promise.all([renderer.render('unsupported', target), renderer.renderToSVG(latex)]);
    assert.equal(target.node.svg, 'unsupported');
    await renderer.render('error markup', target);
    assert.equal(target.node.svg, 'error markup');
    assert.equal(loads.filter(name => name === 'mathjax').length, 1);
});

test('failed resources and both engines rejecting', async () => {
    for (const asset of ['mhchem.min.js', 'temml.min.js', 'Temml-Latin-Modern.css', 'mathjax']) {
        const { renderer, target } = setup('temml', null, asset);
        await renderer.render(asset === 'mathjax' ? 'unsupported' : 'x', target);
        if (asset === 'mathjax') assert.equal(target.textContent, 'Could not load MathJax');
        else assert.equal(target.node.svg, 'x');
    }
});

test('a late SVG cannot overwrite new input or a cleared preview', async () => {
    const { renderer, context, target } = setup('temml');
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    context.MathJax.tex2svgPromise = () => {
        started.resolve();
        return pending.promise;
    };
    const old = renderer.render('unsupported', target);
    await started.promise;
    await renderer.render('new', target);
    pending.resolve({ querySelector: selector => selector === 'svg' });
    await old;
    assert.equal(target.node.latex, 'new');
    await renderer.render('', target);
    assert.equal(target.node, undefined);
});

test('only chemistry needs mhchem in the browser distribution', () => {
    const context = {};
    vm.runInNewContext(fs.readFileSync('js/temml/temml.min.js', 'utf8'), context);
    const formulas = [...menus().keys()];
    const chemistry = formulas.filter(latex => /\\(ce|pu)\{/.test(latex));
    assert.ok(chemistry.length);
    const failures = formulas.filter(latex => {
        try {
            return /<merror|temml-error/.test(context.temml.renderToString(latex, { throwOnError: true }));
        } catch { return true; }
    });
    assert.deepEqual(failures, chemistry);
});
