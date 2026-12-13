import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

function tree(root) {
    return readdirSync(root, { recursive: true }).map(file => join(root, file))
        .filter(file => statSync(file).isFile());
}
const mathjax = tree('js/mathjax');
const temml = readdirSync('js/temml').map(file => 'js/temml/' + file);
const runtime = temml.filter(file => /\.(js|css|woff2)$/.test(file));

console.log('| Assets | Raw B | gzip B | ZIP B |\n|---|---:|---:|---:|');
function measure(label, files, cwd = process.cwd()) {
    const data = files.map(file => readFileSync(join(cwd, file)));
    const raw = data.reduce((sum, buffer) => sum + buffer.length, 0);
    const gzip = data.reduce((sum, buffer) => sum + gzipSync(buffer, { level: 9 }).length, 0);
    const zip = execFileSync('zip', ['-qX9', '-', ...files], { cwd, maxBuffer: 32 * 1024 * 1024 });
    console.log('|', label, '|', raw, '|', gzip, '|', zip.length, '|');
}
measure('MathJax entry', ['js/mathjax/tex-svg.js']);
measure('MathJax tree', mathjax);
for (const file of runtime) measure(file.split('/').pop(), [file]);
measure('Temml runtime', runtime);
measure('Temml tree', temml);
measure('Both trees', mathjax.concat(temml));

if (process.env.EXE_ROOT) {
    const cwd = join(process.env.EXE_ROOT, 'public/app/common');
    measure('eXe MathJax entry', ['exe_math/tex-mml-svg.js'], cwd);
    measure('eXe MathJax tree', tree(join(cwd, 'exe_math')).map(file => file.slice(cwd.length + 1)), cwd);
}
