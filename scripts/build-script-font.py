"""Run with uv run --script scripts/build-script-font.py KaTeX_Script-Regular.ttf."""
# /// script
# dependencies = ["fonttools==4.60.1", "brotli==1.2.0"]
# ///
import hashlib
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
assert len(mapping) == 26 and len(set(mapping.values())) == 26
font['cmap'].tables = []
for fmt, encoding in [(4, 1), (12, 10)]:
    table = CmapSubtable.newSubtable(fmt)
    table.platformID, table.platEncID, table.language = 3, encoding, 0
    table.cmap = {k: v for k, v in mapping.items() if fmt == 12 or k < 65536}
    font['cmap'].tables.append(table)

font.flavor = 'woff2'
font.save(Path(__file__).resolve().parents[1] / 'js/temml/EdiCuaTeXScript.woff2')
