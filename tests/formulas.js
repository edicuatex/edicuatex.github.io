const fs = require('node:fs');
const vm = require('node:vm');

function menus() {
    const expressions = new Map();
    const context = { $i18n: {}, _: value => value };
    for (const file of fs.readdirSync('lang').filter(name => name.endsWith('.js'))) {
        vm.runInNewContext(fs.readFileSync('lang/' + file, 'utf8'), context);
    }
    for (const file of fs.readdirSync('menus', { recursive: true }).filter(name => name.endsWith('.json'))) {
        const data = JSON.parse(fs.readFileSync('menus/' + file));
        for (const category of data.categorias || []) {
            for (const [index, item] of (category.elementos || []).entries()) {
                for (const field of ['latex', 'display']) {
                    const value = item[field];
                    if (!value) continue;
                    function add(latex, language) {
                        if (!expressions.has(latex)) expressions.set(latex, []);
                        expressions.get(latex).push({
                            file, category: category.id || category.nombre, index, field, language,
                            template: field === 'latex' && !!item.display && /\{\s*\}/.test(latex)
                        });
                    }
                    add(value);
                    for (const [language, translations] of Object.entries(context.$i18n)) {
                        if (translations[value] && translations[value] !== value) add(translations[value], language);
                    }
                }
            }
        }
    }
    return expressions;
}

const visual = [
    '1+2=3', '\\frac{1}{1+\\frac{x}{y}}', '\\sqrt{1+\\sqrt{x}}',
    '\\int_0^1 x^2\\,dx', '\\sum_{i=1}^n i', '\\alpha+\\beta=\\gamma', "\\mathscr{ABC}+f'(x)",
    '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}',
    '\\begin{array}{cc}\\hline a&b\\\\c&d\\end{array}',
    '\\ce{2H2 + O2 -> 2H2O}', 'a+b+c+d+e+f+g+h+i+j+k+l=q',
    '\\cancel{x}+\\cancelto{0}{y}'
];

const unsupported = [
    '\\begin{align}x&=1\\\\\\shortintertext{thus}y&=2\\end{align}',
    '\\begin{empheq}[box=\\fbox]{align}a&=b\\end{empheq}',
];

const fallback = [
    '\\begin{numcases}{f(x)=}x&$x>0$\\\\0&otherwise\\end{numcases}',
    '\\begin{subnumcases}{g(x)=}x&$x>0$\\\\0&otherwise\\end{subnumcases}',
    '\\DeclarePairedDelimiter{\\abs}{\\lvert}{\\rvert}\\abs{x}',
    '\\bbox[red]{x}', '\\enclose{circle}{x}', '\\mathds{R}', '\\centernot{=}',
    '\\unicode{65}', '\\nicefrac{a}{b}', '20\\celsius',
    '\\begin{prooftree}\\AxiomC{$P$}\\UnaryInfC{$Q$}\\end{prooftree}',
    '\\begin{empheq}[left=\\empheqlbrace]{align}a&=b\\end{empheq}',
    '\\begin{align}x&=1\\tag{A}\\label{eq:x}\\\\y&=\\ref{eq:x}\\end{align}',
];

const advanced = [
    '\\tag{1}x=y',
    '\\newcommand{\\sq}[1]{#1^2}\\sq{x}',
    '\\mathbb{R}+\\mathcal{A}', '\\hat{x}+π', '\\color{blue}{\\boxed{x}}',
    ...['pmatrix', 'bmatrix', 'vmatrix', 'Vmatrix'].map(env =>
        '\\begin{' + env + '}a_{11}&a_{12}\\\\a_{21}&a_{22}\\end{' + env + '}')
];
module.exports = { menus, visual, advanced, fallback, unsupported };
