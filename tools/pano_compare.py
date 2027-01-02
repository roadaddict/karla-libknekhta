#!/usr/bin/env python3
"""Render live Three.js Irkutsk Airport views matching calibrated Yandex Panoramas
and composite crisp side-by-side comparison sheets (Real Panorama | In-Game Render).

Also captures gameplay hero views (Autumn + Winter) and aerial apron/aircraft views,
and runs a zero-error regression check on Karla Libknekhta 130A.

Usage:
  python3 tools/pano_compare.py --pass-num 1 --panos <scratch>/panos --url http://127.0.0.1:8080
"""
import argparse
import json
import math
import os
import time

from PIL import Image, ImageDraw, ImageFont
from playwright.sync_api import sync_playwright


def make_header_font(size=24):
    for fp in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ]:
        if os.path.exists(fp):
            return ImageFont.truetype(fp, size)
    return ImageFont.load_default()


def composite_pair(real_path, game_path, out_path, title_left, title_right):
    rl = Image.open(real_path).convert("RGB").resize((1280, 720), Image.BILINEAR)
    gm = Image.open(game_path).convert("RGB").resize((1280, 720), Image.BILINEAR)
    hdr = 52
    canvas = Image.new("RGB", (2564, 720 + hdr), (16, 20, 26))
    canvas.paste(rl, (0, hdr))
    canvas.paste(gm, (1284, hdr))
    dr = ImageDraw.Draw(canvas)
    f = make_header_font(22)
    dr.text((18, 13), title_left, fill=(255, 214, 102), font=f)
    dr.text((1302, 13), title_right, fill=(130, 210, 255), font=f)
    dr.rectangle([(1280, 0), (1284, 720 + hdr)], fill=(255, 180, 20))
    canvas.save(out_path)


DISTRICT_META = {
    "airport": {
        "title": "Irkutsk Airport",
        "shots": [
            ("hero_jawa", -42, 92, 2.3, -0.25, 0.02, False, "jawa"),
            ("aerial_apron", 120, -165, 58, 1.57, -0.45, True, "jawa"),
            ("aerial_square", 110, 210, 62, -1.57, -0.48, True, "jawa"),
            ("s7_closeup", 95, -62, 6.5, 2.88, -0.08, True, "jawa"),
        ],
        "winter_shots": ("hero_jawa", "aerial_square", "s7_closeup"),
    },
    "gagarina": {
        "title": "Gagarina Blvd & Angara",
        "shots": [
            ("hero_jawa", 185, -35, 2.3, 1.92, 0.02, False, "jawa"),
            ("embank_closeup", 118, 222, 3.0, 2.15, -0.08, True, "jawa"),
            ("white_house_view", 172, 128, 3.2, 1.15, 0.06, True, "jawa"),
            ("aerial_embankment", -10, 215, 78, 1.15, -0.48, True, "jawa"),
        ],
        "winter_shots": ("hero_jawa", "embank_closeup", "aerial_embankment"),
    },
    "kirov": {
        "title": "Kirov Square & Lower Embankment",
        "shots": [
            ("hero_jawa", 259, 45, 2.3, 1.57, 0.04, False, "jawa"),
            ("lower_embank_closeup", 295, 595, 3.1, 0.22, 0.02, True, "jawa"),
            ("founders_river", 318, 608, 2.8, 2.55, -0.06, True, "jawa"),
            ("aerial_square", 255, -20, 72, 1.57, -0.46, True, "jawa"),
        ],
        "winter_shots": ("hero_jawa", "lower_embank_closeup", "founders_river", "aerial_square"),
    },
}


def capture_views(browser, url, district, views, out_dir, pass_num, winter=False, extra_shots=True):
    meta = DISTRICT_META[district]
    errors = []
    pg = browser.new_page(viewport=dict(width=1280, height=720))
    pg.on("pageerror", lambda e: errors.append(f"PAGEERR: {e}"))
    pg.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
    pg.add_init_script("window.__TEST=1; window.__Q='high'; window.__DPR=1;")
    full_url = f"{url}/index.html?district={district}&test=1&q=high" + ("&winter" if winter else "&autumn")
    print(f"[CMP] loading {full_url} ...")
    t0 = time.time()
    pg.goto(full_url, timeout=120000)
    pg.wait_for_function("window.READY || window.LOADERR", timeout=180000)
    if pg.evaluate("Boolean(window.LOADERR)"):
        raise RuntimeError(f"Game failed to load: {errors}")
    pg.evaluate("document.querySelectorAll('#title, #job, #art, .hud, .t, #fps').forEach(e => e.style.display = 'none');")
    print(f"[CMP] ready in {time.time()-t0:.1f}s | errors={len(errors)}")

    for v in views:
        vid = v["id"]
        is_w_ref = str(v.get("year", "")) == "2025" and district == "kirov"
        if winter and not is_w_ref:
            continue
        pg.evaluate(
            """([x, y, eyeH, yaw, pitch]) => {
                const g = window.game;
                const h = g.terr.on(x, y);
                g.setCam(x, y, h + eyeH, yaw, pitch, true);
                g.draw(0);
            }""",
            [v["x"], v["y"], v["eyeH"], v["yaw_rad"], v["pitch_rad"]],
        )
        prefix = "winter_" if winter else ""
        game_png = os.path.join(out_dir, f"{prefix}{vid}_game_p{pass_num}.png")
        pg.screenshot(path=game_png, timeout=90000)
        cmp_png = os.path.join(out_dir, f"compare_{prefix}pass{pass_num}_{vid}.png")
        composite_pair(
            v["real_png"],
            game_png,
            cmp_png,
            f"YANDEX PANORAMA ({v.get('year', '2026')})  ·  {v['label']}",
            f"IN-GAME RENDER ({'Winter ' if winter else ''}Pass {pass_num})  ·  {meta['title']}",
        )
        print(f"  saved {os.path.basename(cmp_png)}")

    if extra_shots:
        tag = "winter" if winter else "autumn"
        for name, x, y, eh, yaw, pitch, hide, veh in meta["shots"]:
            if winter and name not in meta["winter_shots"]:
                continue
            pg.evaluate(
                """([x, y, eh, yaw, pitch, hide, veh]) => {
                    const g = window.game;
                    g.ride(veh);
                    if (!hide) {
                        g.S.x = x - Math.cos(yaw) * 5.2;
                        g.S.y = y - Math.sin(yaw) * 5.2;
                        g.S.h = yaw; g.S.td = yaw; g.pose(0.016);
                        g.camera(0, 1);
                    } else {
                        const h = g.terr.on(x, y);
                        g.setCam(x, y, h + eh, yaw, pitch, true);
                    }
                    g.draw(0);
                }""",
                [x, y, eh, yaw, pitch, hide, veh],
            )
            out_png = os.path.join(out_dir, f"{district}_{tag}_{name}_p{pass_num}.png")
            pg.screenshot(path=out_png, timeout=90000)
            print(f"  saved {os.path.basename(out_png)}")

    info = pg.evaluate("window.game.info()")
    print(f"[CMP] {meta['title']} ({'winter' if winter else 'autumn'}) info={info} errors={len(errors)}")
    for e in errors[:10]:
        print("  ", e)
    pg.close()
    return errors


def regression_checks(browser, url, out_dir, pass_num):
    all_errs = []
    targets = [
        ("kl_autumn", f"{url}/index.html?test=1&q=medium&autumn"),
        ("kl_winter", f"{url}/index.html?test=1&q=medium&winter"),
        ("airport_autumn", f"{url}/index.html?district=airport&test=1&q=medium&autumn"),
    ]
    for label, full_url in targets:
        errs = []
        pg = browser.new_page(viewport=dict(width=1280, height=720))
        pg.on("pageerror", lambda e: errs.append(f"PAGEERR: {e}"))
        pg.on("console", lambda m: errs.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
        pg.add_init_script("window.__TEST=1; window.__Q='medium'; window.__DPR=1;")
        print(f"[REG] {label}...")
        pg.goto(full_url, timeout=120000)
        pg.wait_for_function("window.READY || window.LOADERR", timeout=180000)
        pg.evaluate("document.querySelectorAll('#title, #job, #art, .hud, .t, #fps').forEach(e => e.style.display = 'none');")
        pg.evaluate("window.game.pose(0.016); window.game.camera(0, 1); window.game.draw(0);")
        out_png = os.path.join(out_dir, f"reg_{label}_p{pass_num}.png")
        pg.screenshot(path=out_png, timeout=90000)
        print(f"  saved {os.path.basename(out_png)} | errors={len(errs)}")
        for e in errs[:10]:
            print("  ", e)
        all_errs.extend(errs)
        pg.close()
    return all_errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--district", default="airport", choices=sorted(DISTRICT_META.keys()))
    ap.add_argument("--panos", required=True)
    ap.add_argument("--views", default=None)
    ap.add_argument("--out", default=None)
    ap.add_argument("--url", default="http://127.0.0.1:8080")
    ap.add_argument("--pass-num", type=int, default=1)
    ap.add_argument("--winter", action="store_true")
    ap.add_argument("--regression", action="store_true")
    ap.add_argument("--only-winter", action="store_true")
    ap.add_argument("--only-regression", action="store_true")
    args = ap.parse_args()

    out_dir = args.out or args.panos
    os.makedirs(out_dir, exist_ok=True)
    views_path = args.views or os.path.join(args.panos, "views.json")
    views = [] if args.only_regression else json.load(open(views_path))
    with sync_playwright() as p:
        b = p.chromium.launch(
            args=[
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
            ]
        )
        errs = []
        if not args.only_regression:
            if not args.only_winter:
                errs += capture_views(b, args.url, args.district, views, out_dir, args.pass_num, winter=False)
            if args.winter or args.only_winter:
                errs += capture_views(b, args.url, args.district, views, out_dir, args.pass_num, winter=True)
        if args.regression or args.only_regression:
            errs += regression_checks(b, args.url, out_dir, args.pass_num)
        b.close()
    print(f"\nDONE district={args.district} pass={args.pass_num} total_errors={len(errs)}")


if __name__ == "__main__":
    main()
