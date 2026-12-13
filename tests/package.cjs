// Verify the actual tarball in a disposable consumer, never in the supplied eXe checkout.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

const dir = fs.mkdtempSync(join(tmpdir(), 'edicuatex-'));
const run = (cmd, args, cwd = dir, env = process.env) =>
    execFileSync(cmd, args, { cwd, env, stdio: 'inherit' });
try {
    const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--pack-destination', dir]));
    const paths = pack.files.map(file => file.path);
    assert(!paths.some(file => /^(js\/mathjax|tests|reports|test-results|node_modules)\//.test(file)));
    for (const folder of ['js/temml', 'lang', 'menus']) {
        for (const name of fs.readdirSync(folder, { recursive: true })) {
            const file = folder + '/' + name;
            if (fs.statSync(file).isFile()) assert(paths.includes(file), file);
        }
    }
    for (const file of ['index.html', 'js/math-renderer.js', 'js/edicuatex-tools.js', 'js/edicuatex.js']) {
        assert(paths.includes(file), file);
    }
    fs.writeFileSync(join(dir, 'package.json'), '{}');
    run('npm', ['install', '--prefer-offline', '--ignore-scripts', '--no-audit', './' + pack.filename]);
    const pkg = join(dir, 'node_modules/edicuatex');
    for (const dep of ['temml', '@playwright/test']) assert(!fs.existsSync(join(dir, 'node_modules', dep)));

    if (process.env.EXE_ROOT) {
        const exe = resolve(process.env.EXE_ROOT);
        fs.mkdirSync(join(dir, 'scripts'));
        fs.copyFileSync(join(exe, 'scripts/vendor-edicuatex.ts'), join(dir, 'scripts/vendor-edicuatex.ts'));
        run('bun', ['scripts/vendor-edicuatex.ts']);
        run('bun', ['scripts/vendor-edicuatex.ts', '--check']);
        const web = join(dir, 'public');
        fs.cpSync(join(exe, 'public/app/common/exe_math'), join(web, 'app/common/exe_math'), { recursive: true });
        fs.cpSync(join(exe, 'public/libs/tinymce_5/js/tinymce'), join(web, 'tiny'), { recursive: true });
        fs.mkdirSync(join(web, 'dist'));
        fs.symlinkSync('../app', join(web, 'dist/app'));
        fs.copyFileSync('tests/host.html', join(web, 'host.html'));
        run('node', [require.resolve('@playwright/test/cli'), 'test', 'exe-assets'], process.cwd(),
            { ...process.env, EXE_WEB: web });
    }

    run('node', ['scripts/vendor-mathjax.mjs'], pkg);
    for (const file of fs.readdirSync('js/mathjax', { recursive: true })) {
        const local = join('js/mathjax', file);
        if (fs.statSync(local).isFile()) assert(fs.readFileSync(local).equals(fs.readFileSync(join(pkg, local))), local);
    }
    for (const profile of ['full', 'slim']) {
        if (profile === 'slim') {
            fs.rmSync(join(pkg, 'js/temml'), { recursive: true });
            assert(!fs.existsSync(join(pkg, 'js/temml')));
            for (const name of ['index.html', 'menus/editor.html']) {
                const file = join(pkg, name);
                fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(
                    /<script src="([^"]*math-renderer.js)"/, '<script data-mathjax-only src="$1"'));
            }
        }
        run('node', [require.resolve('@playwright/test/cli'), 'test', 'distribution'], process.cwd(),
            { ...process.env, PACK_ROOT: pkg, PACK_WEB: profile });
    }
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}
