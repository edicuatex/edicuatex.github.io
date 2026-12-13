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
        editorStorage: { getItem: () => preference, setItem() {} },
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
        MathJax: { startup: {}, texReset() {}, tex2mml() {}, tex2svgPromise: async latex => ({
            svg: latex, querySelectorAll: () => [], querySelector: selector => selector === 'svg'
        }) }
    };
    const renderer = vm.runInNewContext(source + '\nmathRenderer', context);
    const target = { isConnected: true, replaceChildren(node) { this.node = node; } };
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
    pending.resolve({ querySelectorAll: () => [], querySelector: selector => selector === 'svg' });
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

test('skip superseded requests during startup and conversion, preserve export and recover', async () => {
    for (const loading of [true, false]) {
        const { renderer, context, target } = setup('mathjax');
        const gate = Promise.withResolvers();
        const started = Promise.withResolvers();
        const calls = [];
        const convert = context.MathJax.tex2svgPromise;
        if (loading) context.startMathJax = () => gate.promise;
        context.MathJax.tex2svgPromise = async latex => {
            calls.push(latex);
            started.resolve();
            await gate.promise;
            if (latex === 'bad') throw new Error('conversion failed');
            return convert(latex);
        };
        const first = renderer.render('first', target);
        if (!loading) await started.promise;
        const button = { ...target };
        const pending = [first, renderer.render('second', target), renderer.render('third', target),
            renderer.render('button', button), renderer.render('bad', { ...target })];
        button.isConnected = false;
        await renderer.render('', target);
        const image = renderer.renderToSVG('image');
        gate.resolve();
        await Promise.all(pending);
        assert.equal(target.node, undefined);
        assert.equal((await image).svg, 'image');
        await renderer.render('last', target);
        assert.equal(target.node.svg, 'last');
        assert.deepEqual(calls, [...loading ? [] : ['first'], 'bad', 'image', 'last']);
    }
});

test('selection invalidates a queue and explicitly retries failed startup once', async () => {
    const { renderer, context, loads, target } = setup('mathjax', null, 'mathjax');
    let change;
    const select = { addEventListener(type, handler) { change = handler; } };
    context.document.getElementById = () => select;
    renderer.setupSelector(() => {});
    await renderer.render('x', target);
    await renderer.render('y', target);
    assert.deepEqual(loads, ['mathjax']);
    const gate = Promise.withResolvers();
    context.startMathJax = () => gate.promise;
    change();
    const stale = renderer.render('old', target);
    select.value = 'temml';
    change();
    gate.resolve();
    await stale;
    assert.equal(target.node, undefined);
    await renderer.render('new', target);
    assert.equal(target.node.latex, 'new');
});

test('retry a missing chemistry extension only after reselection', async () => {
    const { renderer, context, loads, target } = setup('temml', null, 'mhchem.min.js');
    const select = { addEventListener(type, handler) { this.change = handler; } };
    context.document.getElementById = () => select;
    renderer.setupSelector(() => {});
    await renderer.render('x', target);
    await renderer.render('y', target);
    assert.equal(select.value, 'mathjax');
    assert.equal(target.node.svg, 'y');
    context.document.head.appendChild = node => {
        loads.push(node.src.pathname.split('/').pop());
        node.onload();
    };
    select.value = 'temml';
    select.change();
    await renderer.render('z', target);
    assert.equal(target.node.latex, 'z');
    assert.deepEqual(loads, ['Temml-Latin-Modern.css', 'temml.min.js', 'mhchem.min.js', 'mathjax', 'mhchem.min.js']);
});
