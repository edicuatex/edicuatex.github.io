import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const mathjax = readdirSync('js/mathjax', { recursive: true })
    .map(file => 'js/mathjax/' + file).filter(file => statSync(file).isFile());
const temml = readdirSync('js/temml').map(file => 'js/temml/' + file);
const runtime = temml.filter(file => /\.(js|css|woff2)$/.test(file));

console.log('| Assets | Raw B | gzip B | ZIP B |\n|---|---:|---:|---:|');
function measure(label, files) {
    const data = files.map(file => readFileSync(file));
    const raw = data.reduce((sum, buffer) => sum + buffer.length, 0);
    const gzip = data.reduce((sum, buffer) => sum + gzipSync(buffer, { level: 9 }).length, 0);
    const zip = execFileSync('zip', ['-qX9', '-', ...files], { maxBuffer: 32 * 1024 * 1024 });
    console.log('|', label, '|', raw, '|', gzip, '|', zip.length, '|');
}
measure('MathJax entry', ['js/mathjax/tex-svg.js']);
measure('MathJax tree', mathjax);
for (const file of runtime) measure(file.split('/').pop(), [file]);
measure('Temml runtime', runtime);
measure('Temml tree', temml);
measure('Both trees', mathjax.concat(temml));
