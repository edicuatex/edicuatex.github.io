const temmlBase = new URL('temml/', document.currentScript.src);

const assets = new Map();
function loadAsset(url, stylesheet = false) {
    const key = String(url);
    if (assets.has(key)) return assets.get(key);
    const loading = new Promise((resolve, reject) => {
        const node = document.createElement(stylesheet ? 'link' : 'script');
        if (stylesheet) {
            node.rel = 'stylesheet';
            node.href = url;
        } else {
            node.src = url;
        }
        node.onload = () => resolve();
        node.onerror = () => {
            node.remove();
            reject(new Error('Cannot load ' + url));
        };
        document.head.appendChild(node);
    });
    assets.set(key, loading);
    loading.catch(() => assets.delete(key));
    return loading;
}

// A slim build marks both entry points so stale preferences cannot trigger downloads.
const mathjaxOnly = document.currentScript.hasAttribute?.('data-mathjax-only');

function selectedEngine() {
    try {
        if (mathjaxOnly) return 'mathjax';
        const available = isInExe ? parent.tinymce.activeEditor.settings.edicuatex_available_engines : undefined;
        if (available !== undefined && (!Array.isArray(available) || !available.includes('temml'))) return 'mathjax';
        const value = isInExe ? parent.tinymce.activeEditor.settings.edicuatex_engine
                              : editorStorage.getItem('mathEngine');
        return value === 'temml' ? value : 'mathjax';
    } catch {
        return 'mathjax';
    }
}

const mathRenderer = (() => {
    let engine = selectedEngine();
    let mathjaxReady, temmlReady;
    let mathjaxUnavailable = false;
    let generation = 0;
    let queue = Promise.resolve();
    const requests = new WeakMap();

    async function startTemml() {
        await Promise.all([
            loadAsset(new URL('Temml-Latin-Modern.css', temmlBase), true),
            loadAsset(new URL('temml.min.js', temmlBase))
        ]);
        if (typeof temml === 'undefined') throw new Error('Temml unavailable');
        await loadAsset(new URL('mhchem.min.js', temmlBase));
        await Promise.all([
            document.fonts.load('16px "Latin Modern Math"'),
            document.fonts.load('16px Temml', '𝒜')
        ]);
        temml.renderToString('\\ce{H2O}', { throwOnError: true });
    }

    async function mathjax(latex, display = true, current) {
        await (mathjaxReady ??= startMathJax().catch(error => {
            mathjaxUnavailable = true;
            throw error;
        }));
        // Reset and convert together so menu macros and labels cannot leak into later input.
        const conversion = queue.then(() => {
            if (current && !current()) return null;
            MathJax.texReset();
            MathJax.tex2mml('\\begingroupSandbox');
            return MathJax.tex2svgPromise(latex, { display });
        });
        queue = conversion.catch(() => {});
        const node = await conversion;
        if (node === null) return null;
        // Keep MathJax's diagnostics in previews. Export and parser checks need valid output.
        if (!node.querySelector('svg') || (!current && (
            node.querySelector('[data-mml-node="merror"], merror, [data-mjx-error]') ||
            [...node.querySelectorAll('mtext[mathcolor="red"]')].some(item => item.textContent.startsWith('\\'))
        ))) {
            throw new Error('Syntax error');
        }
        // Firefox needs an explicit multiplier in assistive MathML (MathJax #3638).
        node.querySelectorAll('mjx-assistive-mml mpadded[voffset="height"]').forEach(padded => {
            padded.setAttribute('voffset', '1height');
        });
        return node;
    }

    async function render(latex, target, display = false) {
        const version = generation;
        const request = {};
        requests.set(target, request);
        const current = () => version === generation && requests.get(target) === request && target.isConnected;
        if (!latex) return target.replaceChildren();

        if (engine === 'temml') {
            try {
                await (temmlReady ??= startTemml());
            } catch {
                // Retry only on explicit reselection. Successful assets stay cached.
                temmlReady = undefined;
                if (version !== generation) return;
                engine = 'mathjax';
                const selector = document.getElementById('math-engine');
                if (selector) selector.value = engine;
            }
            if (!current()) return;
            if (engine === 'temml') {
                try {
                    const container = document.createElement('span');
                    temml.render(latex, container, {
                        displayMode: display, throwOnError: true, trust: false, maxExpand: 1000
                    });
                    if (container.querySelector('math') && !container.querySelector('merror, .temml-error, .tml-ref')) {
                        target.replaceChildren(...container.childNodes);
                        return;
                    }
                } catch {
                    // Unsupported TeX and unfinished input both reach this path.
                }
                if (display) {
                    await new Promise(resolve => setTimeout(resolve, 300));
                    if (!current()) return;
                }
            }
        }
        try {
            const node = await mathjax(latex, display, current);
            if (node && current()) target.replaceChildren(node);
        } catch {
            if (current()) target.textContent = mathjaxUnavailable ? _('Could not load') + ' MathJax' : _('Syntax error');
        }
    }

    function setupSelector(refresh) {
        if (isInExe || mathjaxOnly) return;
        const selector = document.getElementById('math-engine');
        document.getElementById('renderer-settings').hidden = false;
        selector.value = engine;
        selector.addEventListener('change', () => {
            generation++;
            engine = selector.value;
            // A partially executed MathJax runtime cannot safely be bootstrapped again.
            if (engine === 'mathjax' && mathjaxUnavailable && !MathJax.startup.promise) {
                mathjaxReady = undefined;
                mathjaxUnavailable = false;
            }
            editorStorage.setItem('mathEngine', engine);
            refresh();
        });
    }

    return { render, setupSelector, renderToSVG: mathjax };
})();
