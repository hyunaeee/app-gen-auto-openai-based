"""Render the production guide using the original crew artwork and a Noto Sans KR variable font."""
import argparse
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[2]
SCALE = 2
PAPER = "#171a19"
INK = "#f3f3e9"
SECONDARY = "#c0c9c3"
MINT = "#9de6d2"
SCENES = [
    ("idea", "아이디어", "어떤 앱을 누구에게 만들지 알려주세요.", "Idea", "Describe the app and who will use it."),
    ("plan", "기획", "기능과 화면, 테스트할 예시를 정합니다.", "Planning", "Define the features, screens and sample records."),
    ("wire", "와이어프레임", "화면 순서를 잡고 눌러 볼 초안을 만듭니다.", "Wireframe", "Build a prototype you can click through."),
    ("quality", "기능·보안 검수", "초안을 실행해 동작과 데이터 처리를 살핍니다.", "Quality review", "Run the prototype and check how it handles data."),
    ("design", "디자인·구현", "그리드와 색을 정하고 그림을 앱에 넣습니다.", "Design and build", "Set the grid and colors, then add the artwork."),
    ("release", "출시 준비", "마지막으로 점검하고 앱과 소스를 묶습니다.", "Release prep", "Check the finished app and package its source."),
]


def draw_guide(language, mobile, font_path):
    ko = language == "ko"
    width, height = (372, 844) if mobile else (1080, 666)
    image = Image.new("RGB", (width * SCALE, height * SCALE), PAPER)
    draw = ImageDraw.Draw(image)

    @lru_cache(maxsize=None)
    def font(size, weight):
        face = ImageFont.truetype(str(font_path), round(size * SCALE))
        face.set_variation_by_axes([weight])
        return face

    def write(x, y, value, size, weight, color=INK):
        draw.text((x * SCALE, y * SCALE), value, font=font(size, weight), fill=color, anchor="lt")

    def lines(x, y, value, max_width, size, leading):
        line = ""
        for word in value.split():
            candidate = (line + " " + word).strip()
            if line and draw.textlength(candidate, font=font(size, 450)) > max_width * SCALE:
                write(x, y, line, size, 450, SECONDARY)
                y += leading
                line = word
            else:
                line = candidate
        write(x, y, line, size, 450, SECONDARY)

    def character(key, center_x, floor_y, maximum_width, maximum_height):
        with Image.open(Path(__file__).with_name("crew-" + key + ".webp")) as source:
            ratio = min(maximum_width * SCALE / source.width, maximum_height * SCALE / source.height)
            art = source.convert("RGBA").resize((round(source.width * ratio), round(source.height * ratio)), Image.Resampling.LANCZOS)
            image.paste(art, (round(center_x * SCALE - art.width / 2), round(floor_y * SCALE - art.height)), art)

    left = 22 if mobile else 51
    write(left, 24 if mobile else 31, "나오너 제작실" if ko else "Inside the MO studio", 28 if mobile else 39, 740)
    write(left, 68 if mobile else 90, "아이디어에서 실행 가능한 앱까지" if ko else "From your idea to a working app", 15 if mobile else 18, 480, SECONDARY)
    if not mobile:
        write(width - 111, 42, "MO", 32, 820, MINT)
    draw.line((left*SCALE, (106 if mobile else 131)*SCALE, (width-left)*SCALE, (106 if mobile else 131)*SCALE), fill="#39413d", width=SCALE)
    for i, (key, kr_title, kr_copy, en_title, en_copy) in enumerate(SCENES):
        title, copy = (kr_title, kr_copy) if ko else (en_title, en_copy)
        number = str(i + 1).zfill(2)
        if mobile:
            top = 119 + i * 118
            character(key, 70, top + 99, 101, 97)
            write(137, top + 7, number, 13, 660, MINT)
            write(137, top + 29, title, 21, 700)
            lines(137, top + 62, copy, 213, 15, 21)
        else:
            x = left + (i % 3) * 337
            top = 144 + (i // 3) * 251
            character(key, x + 124, top + 133, 205, 131)
            write(x, top + 158, number, 15, 680, MINT)
            write(x + 39, top + 148, title, 25, 700)
            lines(x + 39, top + 188, copy, 265, 16, 23)
    output = ROOT / "dist" / "assets" / ("workflow-crew-" + language + ("-mobile" if mobile else "") + ".webp")
    image.save(output, "WEBP", quality=92, method=6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("font", type=Path, help="Noto Sans KR variable TTF with the weight axis")
    args = parser.parse_args()
    for lang in ("ko", "en"):
        for narrow in (False, True):
            draw_guide(lang, narrow, args.font)
