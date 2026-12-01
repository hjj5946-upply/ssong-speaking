"""임시 앱 아이콘 생성 스크립트.

버터 옐로(#FFC83D) 바탕에 어두운 갈색(#2B2118) 글자 "쏭".
필요: Python 3, Pillow, 한글을 지원하는 굵은 글꼴(예: Noto Sans CJK KR Bold).

사용법:  python3 scripts/gen-icons.py [글꼴경로] [ttc 인덱스]
결과물은 저장소에 커밋되어 있으므로, 아이콘을 바꿀 때만 다시 실행하면 된다.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
BRAND = (255, 200, 61)
INK = (43, 33, 24)
TEXT = "쏭"

font_path = sys.argv[1] if len(sys.argv) > 1 else "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"
font_index = int(sys.argv[2]) if len(sys.argv) > 2 else 1  # NotoSansCJK 의 KR 은 보통 1


def make_icon(size: int, text_ratio: float) -> Image.Image:
    image = Image.new("RGB", (size, size), BRAND)
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype(font_path, int(size * text_ratio), index=font_index)
    left, top, right, bottom = draw.textbbox((0, 0), TEXT, font=font)
    x = (size - (right - left)) / 2 - left
    y = (size - (bottom - top)) / 2 - top
    draw.text((x, y), TEXT, font=font, fill=INK)
    return image


def save(image: Image.Image, relative: str) -> None:
    path = ROOT / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, "PNG", optimize=True)
    print("생성:", relative)


# 일반 아이콘: 가득 채운 정사각형 (iOS 는 스스로 모서리를 둥글게 처리한다)
save(make_icon(192, 0.62), "public/icons/icon-192.png")
save(make_icon(512, 0.62), "public/icons/icon-512.png")
# 마스크 가능 아이콘: 안전 영역(가운데 80%) 안에 글자가 들어가도록 더 작게
save(make_icon(512, 0.44), "public/icons/icon-maskable-512.png")
# Next.js 파일 규칙 아이콘 (탭 아이콘, 홈 화면 아이콘)
save(make_icon(192, 0.62), "src/app/icon.png")
save(make_icon(180, 0.62), "src/app/apple-icon.png")
