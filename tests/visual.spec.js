const { test, expect } = require('./browser');
const { visual } = require('./formulas');
const fs = require('node:fs');

test('compare engine specimens', async ({ page, browserName }) => {
    await page.goto('/');
    await page.waitForSelector('.toolbar-btn svg');
    await page.evaluate(async formulas => {
        const sheet = document.createElement('main');
        sheet.style.cssText = 'display:flex;width:1100px;background:white;color:black;font:18px sans-serif';
        document.querySelector('.container').hidden = true;
        document.body.prepend(sheet);
        for (const engine of ['mathjax', 'temml']) {
            const column = document.createElement('section');
            column.id = engine;
            column.style.width = '550px';
            sheet.append(column);
            if (engine === 'temml') {
                const select = document.getElementById('math-engine');
                select.value = 'temml';
                select.dispatchEvent(new Event('change'));
            }
            for (const latex of formulas) {
                const cell = document.createElement('div');
                cell.style.cssText = 'height:100px;display:grid;place-items:center;border:1px solid #eee';
                column.append(cell);
                await mathRenderer.render(latex, cell, true);
            }
        }
        await document.fonts.ready;
        for (const family of ['Temml', 'Latin Modern Math']) {
            if (![...document.fonts].some(font => font.family.replace(/['"]/g, '') === family &&
                font.status === 'loaded')) throw new Error('Missing font ' + family);
        }
    }, visual);
    for (const [engine, selector] of [['temml', 'math'], ['mathjax', 'mjx-container']]) {
        const column = page.locator('#' + engine);
        await expect(column.locator('div > ' + selector)).toHaveCount(visual.length);
        const overflow = await column.locator('div').evaluateAll(cells => cells.flatMap((cell, index) => {
            const box = cell.firstElementChild.getBoundingClientRect();
            const parent = cell.getBoundingClientRect();
            return !box.width || !box.height || box.left < parent.left || box.right > parent.right ||
                box.top < parent.top || box.bottom > parent.bottom ? [index] : [];
        }));
        expect.soft(overflow).toEqual([]);
        if (process.platform === 'darwin') {
            await expect.soft(column).toHaveScreenshot(engine + '.png');
        }
    }
    fs.mkdirSync('reports', { recursive: true });
    await page.locator('main').screenshot({ path: 'reports/' + browserName + '.png' });
});
