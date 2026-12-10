#!/usr/bin/env python3
"""
Генератор QR-кодов для квеста «Код Независимости — 35».

Скрипт создаёт 11 QR-кодов (10 станций + финал) в PNG высокого разрешения
и SVG, а также общий лист для печати A4 (альбомная ориентация).

ВАЖНО: адрес должен быть реальным адресом опубликованного сайта GitHub Pages.
Скрипт намеренно отказывается работать с localhost, приватными IP-адресами
и заведомо временными/шаблонными адресами.

Использование:
    python3 scripts/generate-qr.py
    python3 scripts/generate-qr.py --base-url https://school.github.io/quest-35/
    python3 scripts/generate-qr.py --output qr-codes

Зависимостей, кроме Python 3.10+, нет: генератор QR-кода лежит рядом
в scripts/vendor/qrcodegen.py (MIT License, Project Nayuki).
"""

from __future__ import annotations

import argparse
import html
import ipaddress
import json
import math
import re
import struct
import sys
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
sys.path.insert(0, str(SCRIPT_DIR / "vendor"))

try:
    from qrcodegen import QrCode
except ImportError as exc:  # pragma: no cover - защита от повреждённой поставки
    raise SystemExit(
        "Не найден scripts/vendor/qrcodegen.py. Проверьте целостность проекта."
    ) from exc

DEFAULT_OUTPUT = PROJECT_ROOT / "qr-codes"
DEFAULT_CONFIG = PROJECT_ROOT / "config" / "config.js"
DEFAULT_STATIONS = PROJECT_ROOT / "data" / "stations.js"
TARGET_PNG_SIZE = 1600
QUIET_ZONE_MODULES = 4
EXPECTED_SECRETS = list("ҚАЗАҚСТАН") + ["35"]
HOST_PLACEHOLDER_PATTERNS = (
    "username.github.io",
    "yourname.github.io",
    "your-name.github.io",
    "yourusername.github.io",
    "example.com",
    "example.org",
    "example.net",
    "localhost",
    "test.local",
    "YOUR_",
    "REPLACE_",
    "CHANGE_ME",
)


class QrGenerationError(Exception):
    """Понятная пользователю ошибка генерации."""


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Сгенерировать 11 QR-кодов квеста и лист для печати."
    )
    parser.add_argument(
        "--base-url",
        help=(
            "Адрес опубликованного сайта, например "
            "https://school.github.io/quest-35/. "
            "Если не указан, берётся siteUrl из config/config.js."
        ),
    )
    parser.add_argument(
        "--output",
        default=str(DEFAULT_OUTPUT),
        help="Папка для файлов (по умолчанию qr-codes).",
    )
    parser.add_argument(
        "--config",
        default=str(DEFAULT_CONFIG),
        help="Путь к config/config.js.",
    )
    parser.add_argument(
        "--stations",
        default=str(DEFAULT_STATIONS),
        help="Путь к data/stations.js.",
    )
    return parser.parse_args()


def read_config_site_url(config_path: Path) -> str:
    if not config_path.is_file():
        raise QrGenerationError(f"Не найден конфигурационный файл: {config_path}")
    text = config_path.read_text(encoding="utf-8")
    match = re.search(r"\bsiteUrl\s*:\s*([\"'])(.*?)\1", text)
    if not match:
        raise QrGenerationError(
            "В config/config.js не найдено поле siteUrl. "
            "Добавьте: siteUrl: \"https://username.github.io/repo/\""
        )
    return match.group(2).strip()


def validate_public_base_url(raw_url: str) -> str:
    if not raw_url:
        raise QrGenerationError(
            "Адрес сайта не указан.\n"
            "Заполните siteUrl в config/config.js после публикации на GitHub Pages\n"
            "или передайте --base-url https://username.github.io/repo/"
        )

    parsed = urlsplit(raw_url)
    lower_raw = raw_url.lower()
    if any(pattern.lower() in lower_raw for pattern in HOST_PLACEHOLDER_PATTERNS):
        raise QrGenerationError(
            "Похоже, адрес всё ещё шаблонный или временный: "
            f"{raw_url!r}.\n"
            "Укажите реальный адрес опубликованного сайта GitHub Pages."
        )
    if parsed.scheme != "https":
        raise QrGenerationError(
            "Адрес сайта должен начинаться с https:// — это требование GitHub Pages "
            "и безопасной работы на телефонах."
        )
    if parsed.username or parsed.password:
        raise QrGenerationError("Адрес сайта не должен содержать логин или пароль.")
    if parsed.query or parsed.fragment:
        raise QrGenerationError("Адрес сайта не должен содержать ?query или #fragment.")
    if not parsed.hostname:
        raise QrGenerationError("В адресе сайта не найден домен.")

    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in {"localhost", "0.0.0.0", "::1"} or hostname.endswith(".localhost"):
        raise QrGenerationError("Нельзя создавать финальные QR-коды с адресом localhost.")

    try:
        ip = ipaddress.ip_address(hostname)
    except ValueError:
        ip = None
    if ip is not None:
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            raise QrGenerationError(
                "Нельзя создавать финальные QR-коды с локальным или служебным IP-адресом."
            )

    if hostname.endswith((".local", ".localdomain", ".test", ".invalid", ".example")):
        raise QrGenerationError("Адрес выглядит как локальный или тестовый.")
    if "." not in hostname:
        raise QrGenerationError(
            "Адрес должен быть публичным доменом, например username.github.io."
        )

    path = parsed.path or "/"
    if path.lower().endswith((".html", ".htm")):
        raise QrGenerationError(
            "Укажите корень сайта, а не конкретную HTML-страницу. "
            "Например: https://username.github.io/repo/"
        )
    if not path.endswith("/"):
        path += "/"

    return urlunsplit(("https", parsed.netloc, path, "", ""))


def load_stations(stations_path: Path) -> list[dict]:
    if not stations_path.is_file():
        raise QrGenerationError(f"Не найден файл данных: {stations_path}")
    source = stations_path.read_text(encoding="utf-8")
    match = re.search(
        r"window\.QUEST_STATIONS\s*=\s*(\[.*\])\s*;\s*$",
        source,
        flags=re.DOTALL,
    )
    if not match:
        raise QrGenerationError(
            "Не удалось прочитать window.QUEST_STATIONS из data/stations.js. "
            "Проверьте, что файл содержит корректный JSON-массив."
        )
    try:
        stations = json.loads(match.group(1))
    except json.JSONDecodeError as exc:
        raise QrGenerationError(f"Ошибка в данных станций: {exc}") from exc

    if not isinstance(stations, list) or len(stations) != 10:
        raise QrGenerationError("Ожидается ровно 10 станций в data/stations.js.")

    for index, station in enumerate(stations, start=1):
        if not isinstance(station, dict):
            raise QrGenerationError(f"Станция №{index} описана неверно.")
        if station.get("number") != index:
            raise QrGenerationError(f"Нарушен порядок номеров станций: ожидалась {index}.")
        if station.get("slug") != f"station-{index}":
            raise QrGenerationError(
                f"У станции {index} ожидается slug 'station-{index}'."
            )
        for field in ("title", "location", "secret"):
            if not station.get(field):
                raise QrGenerationError(
                    f"У станции {index} отсутствует поле {field!r}."
                )
        questions = station.get("questions")
        if not isinstance(questions, list) or len(questions) != 5:
            raise QrGenerationError(f"У станции {index} должно быть ровно 5 вопросов.")

    secrets = [str(station["secret"]) for station in stations]
    if secrets != EXPECTED_SECRETS:
        raise QrGenerationError(
            "Последовательность секретных элементов неверна: "
            f"{''.join(secrets)!r}, ожидалось {'ҚАЗАҚСТАН35'!r}."
        )
    return stations


def build_targets(base_url: str, stations: list[dict]) -> list[dict]:
    targets = []
    for station in stations:
        slug = str(station["slug"])
        targets.append(
            {
                "file": slug,
                "url": base_url + slug + "/",
                "heading": f"Станция {station['number']}",
                "title": str(station["title"]),
                "location": str(station["location"]),
            }
        )
    targets.append(
        {
            "file": "finish",
            "url": base_url + "finish/",
            "heading": "Финал",
            "title": "Введите итоговый пароль",
            "location": "Финальная страница",
        }
    )
    if len(targets) != 11:
        raise QrGenerationError("Внутренняя ошибка: должно быть 11 QR-кодов.")
    return targets


def make_qr(url: str) -> QrCode:
    return QrCode.encode_text(url, QrCode.Ecc.MEDIUM)


def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + chunk_type
        + data
        + struct.pack(">I", zlib.crc32(chunk_type + data) & 0xFFFFFFFF)
    )


def write_png(qr: QrCode, path: Path, target_px: int = TARGET_PNG_SIZE) -> int:
    module_count = qr.get_size()
    total_modules = module_count + QUIET_ZONE_MODULES * 2
    scale = max(1, math.ceil(target_px / total_modules))
    dimension = total_modules * scale
    row_bytes = (dimension + 7) // 8

    raw_rows = bytearray()
    for py in range(dimension):
        # 1 = белый, 0 = чёрный. Свободные биты справа остаются белыми.
        row = bytearray(b"\xff" * row_bytes)
        module_y = py // scale - QUIET_ZONE_MODULES
        if 0 <= module_y < module_count:
            for px in range(dimension):
                module_x = px // scale - QUIET_ZONE_MODULES
                if 0 <= module_x < module_count and qr.get_module(module_x, module_y):
                    row[px // 8] &= ~(1 << (7 - (px % 8)))
        raw_rows.append(0)  # PNG filter type 0 (None)
        raw_rows.extend(row)

    ihdr = struct.pack(">IIBBBBB", dimension, dimension, 1, 0, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n"
    png += png_chunk(b"IHDR", ihdr)
    png += png_chunk(b"IDAT", zlib.compress(bytes(raw_rows), 9))
    png += png_chunk(b"IEND", b"")
    path.write_bytes(png)
    return dimension


def svg_escape(value: str) -> str:
    return html.escape(value, quote=True)


def write_svg(qr: QrCode, path: Path, url: str) -> None:
    module_count = qr.get_size()
    total = module_count + QUIET_ZONE_MODULES * 2
    paths: list[str] = []

    for y in range(module_count):
        x = 0
        while x < module_count:
            if not qr.get_module(x, y):
                x += 1
                continue
            run_start = x
            while x < module_count and qr.get_module(x, y):
                x += 1
            run_len = x - run_start
            paths.append(
                f"M{run_start + QUIET_ZONE_MODULES} {y + QUIET_ZONE_MODULES}"
                f"h{run_len}v1h-{run_len}z"
            )

    path_data = " ".join(paths)
    svg = f"""<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="{TARGET_PNG_SIZE}" height="{TARGET_PNG_SIZE}" viewBox="0 0 {total} {total}" role="img" aria-labelledby="title desc">
  <title id="title">QR-код: {svg_escape(url)}</title>
  <desc id="desc">Чёрно-белый QR-код с полем тишины. Ведёт на {svg_escape(url)}</desc>
  <rect width="{total}" height="{total}" fill="#ffffff"/>
  <path d="{path_data}" fill="#000000" shape-rendering="crispEdges"/>
</svg>
"""
    path.write_text(svg, encoding="utf-8")


def build_print_sheet(targets: list[dict], base_url: str, generated_at: str) -> str:
    cards = []
    for target in targets:
        qr_file = f"{target['file']}.png"
        cards.append(
            f"""      <article class="card">
        <img class="qr" src="{html.escape(qr_file)}" alt="QR-код: {html.escape(target['heading'])} — {html.escape(target['title'])}, {html.escape(target['url'])}" width="1600" height="1600">
        <div class="caption">
          <div class="caption-top"><span class="heading">{html.escape(target['heading'])}</span><span class="quest-mark">Код Независимости — 35</span></div>
          <h2>{html.escape(target['title'])}</h2>
          <p class="location">{html.escape(target['location'])}</p>
          <p class="url">{html.escape(target['url'])}</p>
        </div>
      </article>"""
        )

    pages = []
    for page_index in range(0, len(cards), 2):
        pair = cards[page_index:page_index + 2]
        page_class = "page single" if len(pair) == 1 else "page"
        pages.append(
            f"""  <section class="{page_class}">
    <header class="page-header"><span>Код Независимости — 35</span><span>QR-коды квеста</span></header>
    <div class="cards">
{chr(10).join(pair)}
    </div>
  </section>"""
        )

    return f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>QR-коды квеста «Код Независимости — 35» · лист для печати</title>
  <style>
    @page {{
      size: A4 landscape;
      margin: 8mm;
    }}

    * {{ box-sizing: border-box; }}

    html {{
      background: #e9eef2;
      color: #000;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }}

    body {{ margin: 0; }}

    .screen-note {{
      max-width: 281mm;
      margin: 8mm auto 0;
      padding: 4mm 5mm;
      border: 1px solid #9aa8b2;
      background: #fff;
      font-size: 11pt;
      line-height: 1.45;
    }}

    .screen-note strong {{ display: block; margin-bottom: 2mm; }}

    .page {{
      width: 297mm;
      min-height: 210mm;
      margin: 8mm auto;
      padding: 8mm;
      background: #fff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      break-after: page;
      page-break-after: always;
    }}

    .page:last-of-type {{
      break-after: auto;
      page-break-after: auto;
    }}

    .page-header {{
      display: flex;
      justify-content: space-between;
      padding-bottom: 2mm;
      border-bottom: 0.35mm solid #000;
      font-size: 9pt;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }}

    .cards {{
      display: flex;
      flex-wrap: nowrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: 8mm;
      padding: 3mm 0;
    }}

    .page.single .cards {{
      justify-content: center;
    }}

    .card {{
      width: 135mm;
      flex: 0 0 135mm;
      padding: 0;
      border: 0.35mm solid #000;
      background: #fff;
      break-inside: avoid;
      page-break-inside: avoid;
    }}

    .qr {{
      display: block;
      width: 135mm;
      height: 135mm;
      margin: 0 auto;
      image-rendering: pixelated;
    }}

    .caption {{
      padding: 3mm 4mm 4mm;
      border-top: 0.35mm solid #000;
      text-align: center;
    }}

    .caption-top {{
      display: flex;
      justify-content: space-between;
      gap: 3mm;
      margin-bottom: 1mm;
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }}

    .quest-mark {{
      font-size: 7pt;
      letter-spacing: 0.04em;
    }}

    .caption h2 {{
      margin: 0;
      font-size: 15pt;
      line-height: 1.12;
    }}

    .location {{
      margin: 1.5mm 0 0;
      font-size: 10pt;
      font-weight: 700;
    }}

    .url {{
      margin: 1mm 0 0;
      font-size: 7.5pt;
      line-height: 1.25;
      overflow-wrap: anywhere;
      word-break: break-all;
    }}

    @media print {{
      html {{ background: #fff; }}
      .screen-note {{ display: none !important; }}

      .page {{
        width: 281mm;
        height: 194mm;
        min-height: 0;
        margin: 0;
        padding: 0;
      }}

      .cards {{ padding: 2mm 0; }}
    }}
  </style>
</head>
<body>
  <aside class="screen-note">
    <strong>Перед печатью</strong>
    Печать: A4, альбомная ориентация, масштаб 100% (не «по размеру страницы»),
    поля по умолчанию. На листе по два QR-кода; размер каждого — 13,5 × 13,5 см
    вместе с полем тишины. После печати проверьте каждый QR-код камерой телефона.
    Сгенерировано: {html.escape(generated_at)}. Адрес сайта: {html.escape(base_url)}.
  </aside>
{chr(10).join(pages)}
</body>
</html>
"""


def write_manifest(
    output_dir: Path,
    base_url: str,
    generated_at: str,
    targets: list[dict],
) -> None:
    manifest = {
        "quest": "Код Независимости — 35",
        "baseUrl": base_url,
        "generatedAt": generated_at,
        "count": len(targets),
        "codes": [
            {
                "file": f"{target['file']}.png",
                "svg": f"{target['file']}.svg",
                "heading": target["heading"],
                "title": target["title"],
                "location": target["location"],
                "url": target["url"],
            }
            for target in targets
        ],
    }
    (output_dir / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    readme = (
        "QR-коды квеста «Код Независимости — 35»\n"
        "==========================================\n\n"
        f"Адрес сайта: {base_url}\n"
        f"Сгенерировано: {generated_at}\n"
        f"Количество кодов: {len(targets)}\n\n"
        "Файлы:\n"
        "  station-1.png … station-10.png — QR-коды станций (PNG 1600+ px)\n"
        "  station-1.svg … station-10.svg — векторные версии\n"
        "  finish.png / finish.svg — финальная страница\n"
        "  print-sheet.html — общий лист для печати (A4, альбомная)\n"
        "  manifest.json — соответствие файлов и адресов\n\n"
        "Печать: откройте print-sheet.html в браузере, выберите A4, альбомную\n"
        "ориентацию и масштаб 100%. Размер каждого QR-кода — 13,5 × 13,5 см.\n"
    )
    (output_dir / "README.txt").write_text(readme, encoding="utf-8")


def main() -> int:
    args = parse_args()
    try:
        if args.base_url is not None:
            raw_base_url = args.base_url
        else:
            raw_base_url = read_config_site_url(Path(args.config))
        base_url = validate_public_base_url(raw_base_url.strip())
        stations = load_stations(Path(args.stations))
        targets = build_targets(base_url, stations)

        output_dir = Path(args.output).resolve()
        output_dir.mkdir(parents=True, exist_ok=True)

        almaty_tz = timezone(timedelta(hours=5))
        generated_at = datetime.now(almaty_tz).strftime("%d.%m.%Y %H:%M")
        print(f"Адрес сайта: {base_url}")
        print(f"Папка вывода: {output_dir}")
        print()

        for target in targets:
            qr = make_qr(target["url"])
            png_path = output_dir / f"{target['file']}.png"
            svg_path = output_dir / f"{target['file']}.svg"
            dimension = write_png(qr, png_path)
            write_svg(qr, svg_path, target["url"])
            version = (qr.get_size() - 17) // 4
            print(
                f"  {target['heading']:<12} {target['title']:<32} "
                f"{png_path.name:<16} {dimension}x{dimension}px, QR v{version}"
            )
            print(f"  {'':<12} → {target['url']}")

        print_sheet = build_print_sheet(targets, base_url, generated_at)
        (output_dir / "print-sheet.html").write_text(print_sheet, encoding="utf-8")
        write_manifest(output_dir, base_url, generated_at, targets)

        print()
        print(f"Готово: {len(targets)} QR-кодов.")
        print(f"Печатный лист: {output_dir / 'print-sheet.html'}")
        print(f"Манифест: {output_dir / 'manifest.json'}")
        return 0
    except QrGenerationError as exc:
        print(f"\nОшибка: {exc}\n", file=sys.stderr)
        print(
            "Подсказка: опубликуйте сайт на GitHub Pages, укажите реальный адрес\n"
            "в config/config.js (siteUrl) и запустите скрипт снова.\n"
            "Пример: python3 scripts/generate-qr.py "
            "--base-url https://school.github.io/quest-35/\n",
            file=sys.stderr,
        )
        return 2
    except OSError as exc:
        print(f"\nОшибка файловой системы: {exc}\n", file=sys.stderr)
        return 3


if __name__ == "__main__":
    raise SystemExit(main())
