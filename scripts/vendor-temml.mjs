import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const target = new URL('../js/temml/', import.meta.url);
// Both fonts are committed separately. See js/temml/NOTICE.txt.
for (const [file, expected] of Object.entries({
    'latinmodernmath.woff2': '0c1e844b33b8811709b462102e6ce3b1af800a82028bc1a7514878c362d556d5',
    'EdiCuaTeXScript.woff2': 'd5b86581c19f4758715469a8b285c12010706ba2d14c98a72532c7271dce2de2'
})) {
    const font = readFileSync(new URL(file, target));
    if (createHash('sha256').update(font).digest('hex') !== expected) {
        throw new Error('Unexpected font ' + file);
    }
}

// Temml's original supplemental font carries a non-commercial restriction.
// Use the OFL script capitals and Latin Modern's own prime glyphs.
const css = 'Temml-Latin-Modern.css';
const stylesheet = readFileSync(require.resolve('temml/dist/' + css), 'utf8')
    .replaceAll('Temml.woff2', 'EdiCuaTeXScript.woff2')
    .replace('font-family: Temml;', 'font-family: "Latin Modern Math", math;');
writeFileSync(new URL(css, target), stylesheet);

for (const file of ['dist/temml.min.js', 'contrib/mhchem/mhchem.min.js', 'LICENSE']) {
    copyFileSync(require.resolve('temml/' + file), new URL(file.split('/').pop(), target));
}
copyFileSync(require.resolve('mathjax/LICENSE'), new URL('Apache-2.0.txt', target));
