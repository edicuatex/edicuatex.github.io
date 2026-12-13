# Renderer evaluation

Temml 0.14.1 is experimental. MathJax 4.1.3 remains the default and is
needed for SVG, PNG and some hand-written TeX. See the [English](README.md)
and [Spanish](README_es.md) setup guides.

## Menu and legacy coverage

Run `npm run test:compatibility` for Chromium or `npm run test:e2e` for all
three browsers. Each `reports/compatibility-*.json` records direct results
before exercising fallback. The suite reads insertion and display strings
recursively and includes translations that change them. It treats an insertion
with empty slots and a separate display example as a template and tests both.

| Menus | Count |
|---|---:|
| Occurrences including translations | 604 |
| Distinct before translation | 531 |
| Distinct including translations | 560 |
| Template only | 42 |
| Chemistry requiring mhchem | 13 |
| Direct Temml / direct MathJax | 560 / 560 |
| Requiring fallback / neither | 0 / 0 |

These are parser and markup checks. They do not establish mathematical or
visual equivalence. The Node test runs the actual minified browser build
without mhchem to isolate its contribution.

[Separate fixtures](tests/formulas.js) cover the following cases.

- MathJax handles `numcases`, `subnumcases`, `\DeclarePairedDelimiter`, `\bbox`,
  `\enclose`, `\mathds`, `\centernot`, `\unicode`, `\nicefrac`, `\celsius`,
  `prooftree` and left-braced `empheq` after Temml fails. Some require
  MathJax extensions that this change enables through autoload.
- Both reject `\shortintertext` and `empheq[box=\fbox]` here. Check the
  source in the target application before relying on additional packages.
- Display `\tag` works directly. Unresolved Temml reference placeholders
  trigger fallback. Labels and macros are isolated per conversion. References
  between separate editor sessions or formulas are outside this model.
- The comparison sheets in `reports/` show MathJax on the left. Inspect nested
  radicals for doubled bars, arrays with `\hline` for displaced cells and
  `\cancelto` for arrow placement. In the reviewed macOS samples the radical
  and first cell looked aligned. The arrow and spacing vary between engines.
  [Temml #112](https://github.com/ronkok/Temml/issues/112) discusses cancellation
  support. No exact upstream defect match was confirmed. A command blacklist
  would force fallback even for correctly displayed formulas.

## Measurements

Run `npm run sizes` for raw file bytes, summed per-file gzip level 9 and a
single Info-ZIP archive per row (`zip -X9`). Trees include notices. The
combined row covers both renderer directories, excluding application code.

| Assets | Raw B | gzip B | ZIP B |
|---|---:|---:|---:|
| MathJax entry | 1849625 | 614935 | 615351 |
| MathJax tree | 13695887 | 4296904 | 4315728 |
| EdiCuaTeXScript.woff2 | 9748 | 9771 | 9927 |
| Temml-Latin-Modern.css | 9506 | 3046 | 3204 |
| latinmodernmath.woff2 | 388456 | 388467 | 388527 |
| mhchem.min.js | 34762 | 8234 | 8385 |
| temml.min.js | 169123 | 50189 | 50277 |
| Temml runtime | 611595 | 459707 | 460232 |
| Temml tree | 630561 | 467482 | 468593 |
| Both trees | 14326448 | 4764386 | 4784299 |

Both engines together add 630,561 bytes to the checkout. The npm package
excludes the MathJax tree and includes the Temml tree. A hypothetical
Temml-only checkout would save 13,065,326 renderer bytes versus MathJax
alone, before accounting for any replacement export or fallback mechanism.

Run `npm run benchmark` separately. The table shows medians of seven fresh
browser contexts per engine on macOS 26.4 arm64, Node 26.15.0, Playwright
1.66.0 and headless Chromium 160.0.8195.19 over uncompressed loopback HTTP.
Routing disables browser cache. Cold time combines navigation, engine startup,
the first preview and 14 buttons. Warm timings cover DOM conversion without
waiting for paint. Requests and JS response bodies count renderer paths only.

| Engine | Cold ms | 100 previews ms | Warm toolbar ms | Requests | JS bytes |
|---|---:|---:|---:|---:|---:|
| MathJax | 105.8 | 15.3 | 3.5 | 11 | 1,958,721 |
| Temml | 59.6 | 1.2 | 0.3 | 5 | 203,885 |

The initial JS difference was 1,754,836 bytes. Later fallback or export
downloads MathJax too. Timing varies with hardware, the menu and network.
No reliable cross-engine heap measurement was made.

## Maintenance and review

The checkout and npm package contain all Temml assets. Normal vendoring
checks the font hashes and copies the pinned browser scripts unchanged.
The stylesheet points to a locally rebuilt script alphabet and uses Latin
Modern for primes. The original Temml.woff2 font has a non-commercial
restriction in its embedded name record 13. The replacement uses the
OFL-licensed KaTeX Script source with a new family name and Unicode mapping.
See [NOTICE](js/temml/NOTICE.txt) for provenance and the Latin Modern
download revision. To reproduce the supplementary font only, use a temporary
directory for the archive and run from the project root with uv installed.

```sh
dir=$(mktemp -d)
npm pack katex@0.16.22 --pack-destination "$dir"
tar -xOf "$dir/katex-0.16.22.tgz" package/dist/fonts/KaTeX_Script-Regular.ttf > "$dir/script.ttf"
uv run --script scripts/build-script-font.py "$dir/script.ttf"
npm run vendor
```

The script verifies the TTF hash. Review the licenses, generated CSS, hashes
and glyphs on any dependency upgrade. Run `npx playwright test visual` to
compare against [per-engine references](tests/visual.spec.js-snapshots) on
macOS 26. Other platforms run geometry checks and produce comparison sheets.
Review actual, expected and diff images before deliberately updating a
baseline. CI never updates the committed references. The app has no separate
dark theme.

### Manual assistive technology checklist

Repeat with NVDA and Firefox, JAWS and Chrome, and VoiceOver and Safari.

1. Tab to the named selector, change engines and check focus and the selected value.
2. Activate a translated toolbar button by keyboard and return to the input.
3. Read a fraction, indexed radical and matrix. Check numerator, denominator,
   index and cell order, and that the SVG and its assistive copy are read once.
4. Type an incomplete command, correct it and trigger fallback. Check error
   announcement, recovery and cursor position.
5. Check zoom, forced colors, image dialog and keyboard return to the editor.

Automated MathML, keyboard and layout assertions cannot establish screen-reader
support. Test real eXeLearning exports separately before changing host defaults.
