"""본문 글꼴(Wanted Sans)을 자주 쓰는 글자와 드문 글자 두 파일로 나눈다.

브라우저는 화면에 있는 글자가 든 파일만 받는다. 한글 11,172자가 든 한 파일은 1.3MB라 첫 화면의 글씨가 늦게 바뀌었다.
자주 쓰는 쪽은 한글 2,350자(KS X 1001)와 숫자·영문·기호다. 글자 모양은 바꾸지 않는다(OFL이 허락한다).
제목 글꼴(배스킨라빈스체)은 고쳐도 되는지 확인되지 않아 건드리지 않는다.

쓰는 법: python -m pip install fonttools brotli && python apps/app/scripts/split-font.py
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

APP = Path(__file__).resolve().parent.parent
SOURCE = APP / "assets/fonts/wanted-sans-variable.woff2"

letters = set(TTFont(SOURCE).getBestCmap())
hangul = {code for code in letters if 0xAC00 <= code <= 0xD7A3}
common = {ord(bytes([high, low]).decode("euc-kr")) for high in range(0xB0, 0xC9) for low in range(0xA1, 0xFF)} & hangul


def write(name: str, codes: set[int]) -> None:
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.notdef_outline = True
    font = TTFont(SOURCE)
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=codes)
    cutter.subset(font)
    font.flavor = "woff2"
    target = APP / f"public/fonts/wanted-sans-{name}.woff2"
    font.save(target)
    print(name, len(codes), "글자", target.stat().st_size // 1024, "KB")


def ranges(codes: set[int]) -> str:
    runs: list[list[int]] = []
    for code in sorted(codes):
        if runs and runs[-1][1] == code - 1:
            runs[-1][1] = code
        else:
            runs.append([code, code])
    return ",".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


write("common", (letters - hangul) | common)
write("rare", hangul - common)
(APP / "src/theme/rare-hangul.ts").write_text(
    "/** 본문 글꼴의 드문 한글. 이 글자가 화면에 있을 때만 그 파일을 받는다. scripts/split-font.py가 만든다(손으로 고치지 않는다) */\n"
    f'export const RARE_HANGUL =\n  "{ranges(hangul - common)}";\n',
    encoding="utf-8",
    newline="\n",
)
