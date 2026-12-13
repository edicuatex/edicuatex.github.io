"""Run with uv run --script scripts/build-script-font.py KaTeX_Script-Regular.ttf."""
# /// script
# dependencies = ["fonttools==4.60.1", "brotli==1.2.0"]
# ///
import hashlib
from io import BytesIO
import unicodedata
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

source = Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest() != '1c67f068fea8bb09bf099c088b1cf64bd27516a6e07f4684344873564bb66a67':
    raise ValueError('Expected KaTeX_Script-Regular.ttf from katex@0.16.22')

font = TTFont(source, recalcTimestamp=False)
for record in font['name'].names:
    if record.nameID in (1, 3, 4, 6):
        name = record.toUnicode().replace('KaTeX_Script', 'EdiCuaTeXScript')
        record.string = name.encode(record.getEncoding())

# Eight script capitals were assigned before the Mathematical Alphanumeric Symbols block.
letters = '𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵'
original = font.getBestCmap()
mapping = {ord(letter): original[65 + index] for index, letter in enumerate(letters)}
if unicodedata.normalize('NFKC', letters) != 'ABCDEFGHIJKLMNOPQRSTUVWXYZ':
    raise ValueError('Invalid script alphabet')
font['cmap'].tables = []
for fmt, encoding in [(4, 1), (12, 10)]:
    table = CmapSubtable.newSubtable(fmt)
    table.platformID, table.platEncID, table.language = 3, encoding, 0
    table.cmap = {k: v for k, v in mapping.items() if fmt == 12 or k < 65536}
    font['cmap'].tables.append(table)

font.flavor = 'woff2'
output = BytesIO()
font.save(output)
data = output.getvalue()
root = Path(__file__).resolve().parents[1] / 'js/temml'
target = root / 'EdiCuaTeXScript.woff2'
if hashlib.sha256(data).hexdigest() != 'd5b86581c19f4758715469a8b285c12010706ba2d14c98a72532c7271dce2de2':
    raise ValueError('Unexpected font build. Check the source and pinned tools.')

rebuilt = TTFont(BytesIO(data), checkChecksums=2)
rebuilt.ensureDecompiled()
if rebuilt.getBestCmap() != mapping or len(set(mapping.values())) != 26:
    raise ValueError('Incomplete Unicode mapping')
for record in rebuilt['name'].names:
    if record.nameID in (1, 3, 4, 6, 16, 17) and 'KaTeX_Script' in record.toUnicode():
        raise ValueError('Reserved font name in derived font identity')
if 'SIL Open Font License' not in rebuilt['name'].getDebugName(13):
    raise ValueError('Missing OFL notice')
latin = TTFont(root / 'latinmodernmath.woff2', checkChecksums=2)
latin.ensureDecompiled()
if not set(map(ord, letters + '′″‴‵‶‷⁗')).issubset(latin.getBestCmap()):
    raise ValueError('Incomplete Latin Modern script or prime coverage')

if '--check' in sys.argv:
    if target.read_bytes() != data:
        raise ValueError('Committed font differs from rebuild')
else:
    target.write_bytes(data)
