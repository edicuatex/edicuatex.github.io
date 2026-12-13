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

## Runtime and integration checks

Preview and menu conversions share one serialized MathJax queue. Each request
checks its target, engine generation and latest request before conversion and
before insertion. Export owns its own conversion. Work already inside MathJax
finishes. On a network failure reselect the engine to retry missing assets.
Reload after partial MathJax initialization or to retry in a host-controlled
session. No retry loop runs while typing.

Against upstream `c7e498f`, the same Chromium parser probe produced red
undefined-command text for `\shortintertext`, `\mathds`, `\centernot`,
`\nicefrac` and `\celsius`. Both empheq examples reported an unknown
environment. The new autoload configuration fixes four of these commands
and the braced environment. Unsupported input gets a translated error.
The SVG path keeps assistive MathML, spelling a height multiplier explicitly
for [Firefox interoperability](https://github.com/mathjax/MathJax/issues/3638).
The Temml equation counter resets for each preview and button. Structural
tests check fractions, roots, scripts, fences, matrix order, chemistry and
a tagged reference within one expression.

CI runs the simulated host, CSP, offline, security, markup and geometry tests
on Ubuntu and macOS. Linux also checks the installed npm tarball and recreates
the standalone MathJax tree byte for byte. Run `npm run test:package` with
registry access for consumer installation. Browser tests block external URLs.

For the optional integration run, set `EXE_ROOT` to a trusted local eXeLearning
checkout. With Bun installed, the test executes a copy of the checkout's
vendoring script in a temporary consumer and verifies it with `--check`.
No external checkout is needed in CI.

```sh
export EXE_ROOT=/absolute/path/to/exelearning
git -C "$EXE_ROOT" rev-parse HEAD
npm run test:package
npm run sizes
```

Tested at [0377916](https://github.com/exelearning/exelearning/tree/037791672013ce73d592351c8ed9197dc4113ec4).
The twelve cases use the actual TinyMCE 5 plugin, packaged editor,
`tex-mml-svg.js`, local extensions and glyph ranges in Chromium, Firefox
and WebKit. All 560 expressions converted with the reduced tree. Legacy and
explicit settings, absolute and root-relative URLs, static `./app/` under
`/dist/`, PNG, fallback and save/reopen of comparisons, entities and percent
signs passed. TinyMCE 5's Chromium unload policy warning is expected only
in this harness. TinyMCE consumes HTML, so the editor escapes text at that
boundary. The plugin URL-encodes selection once.

The harness supplies the host globals and serves files over loopback HTTP.
It does not run the eXe backend, service worker, Electron build or export
pipeline. eXe omits some optional MathJax glyph ranges and the bbm/bboldx
extensions. Menu coverage cannot guarantee arbitrary document support.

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
| eXe MathJax entry | 1849738 | 614976 | 615231 |
| eXe MathJax tree | 4480505 | 1508447 | 1519527 |

Both engines together add 630,561 bytes to the checkout. The npm package
excludes the MathJax tree and includes the Temml tree. A hypothetical
Temml-only checkout would save 13,065,326 renderer bytes versus MathJax
alone, before accounting for any replacement export or fallback mechanism.

Run `npm run benchmark` separately. Seven fresh contexts per engine used
macOS 26.4 arm64, Node 26.15.0, Playwright 1.66.0 and headless Chromium
160.0.8195.19 at 1280 × 900. Routing disables caching on uncompressed
loopback HTTP. Times are medians in ms with observed min–max.

| Work | MathJax | Temml |
|---|---:|---:|
| Navigation to first preview and 14 buttons in DOM | 102.4 (100.4–112.4) | 61.2 (56.2–66.0) |
| Same startup through fonts and two animation frames | 124.9 (119.2–145.0) | 86.4 (75.5–88.6) |
| 100 warm conversions and insertions | 14.4 (14.1–16.0) | 1.3 (1.2–1.4) |
| Warm toolbar | 3.1 (2.9–3.8) | 0.3 (0.3–0.4) |
| 100 updates forcing layout each time | 16.2 (15.6–16.7) | 3.6 (3.2–3.9) |
| Same batch through two final frames | 33.0 (32.6–33.3) | 33.3 (32.4–34.1) |

The two-frame wait gives the browser a paint opportunity. It cannot measure
physical display time. Warm timings include conversion and DOM replacement
together. The layout loop checks each result's renderer and bounding box.
The earlier conversion-only run (15.3 and 1.2 ms including insertion) did
not force layout. No heap or per-keystroke paint claim follows from these runs.

| Initial renderer resources | Requests | JS body bytes | Resource Timing transfer bytes |
|---|---:|---:|---:|
| MathJax | 11 | 1,958,721 | 1,962,021 |
| Temml | 5 | 203,885 | 613,095 |

Transfer includes browser-estimated headers, styles and fonts. Fallback and
PNG generation subsequently load MathJax. The host tree plus Temml would
total 5,111,066 bytes, up from 4,480,505. No host package was rebuilt.

## Maintenance and review

The checkout and npm package contain all Temml assets. Normal vendoring
checks the font hashes and copies the pinned browser scripts unchanged.
The stylesheet points to a locally rebuilt script alphabet and uses Latin
Modern for primes. The original Temml.woff2 font has a non-commercial
restriction in its embedded name record 13. The npm and upstream dist
files matched. [Temml #165](https://github.com/ronkok/Temml/issues/165)
asks for clarification. Latin Modern covers the alphabet but using it alone
would give `\mathscr` and `\mathcal` identical glyphs. The replacement uses the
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

Add `--check` to the uv command to compare without writing. The script checks
both hashes, the decoded font, family names, 26 capitals and seven primes.
The original reserved name remains in the source license notice only.
See the [OFL FAQ](https://openfontlicense.org/ofl-faq/) and
[Latin Modern Math](https://ctan.org/pkg/lm-math). We retain the unmodified
Latin Modern file and GUST terms. These are provenance checks, not a legal opinion.

Review the licenses, generated CSS, hashes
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

## Distribution profiles

The gear opens **Math renderer (experimental)**. Interactive MathJax and
fallback show the original red unknown commands and TeX diagnostics.
Compatibility and PNG checks reject error nodes and unresolved commands.

The standard package includes Temml. After installing local MathJax, a
consumer can omit exactly `js/temml/`. In a standalone slim build add
`data-mathjax-only` to the existing math-renderer.js script in index.html
and menus/editor.html. This hides the setting and overrides stored choices
without probing the filesystem. Without a declaration a request for missing
Temml can fail before MathJax takes over. A legacy host defaults to MathJax.
TinyMCE can restrict selection with `edicuatex_available_engines: ['mathjax']`
or allow both with `['mathjax', 'temml']`. The latter still requires
`edicuatex_engine: 'temml'` to select it. MathJax is always required.

Run `npm run test:package` after installing the browsers. It serves the
installed tarball before and after removing Temml. Run
`EXE_ROOT=/path/to/exelearning npm run sizes` for raw, gzip and ZIP
measurements of runtime files, excluding packaging scripts and docs.
The optional directory adds 630,561 raw bytes. ZIP overhead depends on paths.

For exelearning/exelearning#2909, filter js/temml/ out of the vendoring plan
unless EXE_ENABLE_TEMML=true. Share that plan with --check and rebuild the
target from scratch. Generate the TinyMCE allowlist from the same flag before
building bundles and precache manifests. Rebuild static and Electron staging
directories cleanly. Check final archives and Docker layers too, including
production node_modules/edicuatex, which may contain a second copy.
The existing downstream script copies both. The temporary experiment covered
vendoring and drift checks only.

## Reviewing snapshots without a Mac

Once the workflow is on the default branch, open Actions → Review renderer
snapshots → Run workflow and select the branch. Download the SHA-labelled
artifact, inspect reports/ and compare tests/visual.spec.js-snapshots/ with
the checkout at that SHA. Copy only deliberately approved PNGs into that
directory, review the diff and submit a commit for normal CI. The manual
job has read-only permissions. Normal CI never updates references.
