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


def capture_views(browser, url, views, out_dir, pass_num, winter=False, extra_shots=True):
    errors = []
    pg = browser.new_page(viewport=dict(width=1280, height=720))
    pg.on("pageerror", lambda e: errors.append(f"PAGEERR: {e}"))
    pg.on("console", lambda m: errors.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
    pg.add_init_script("window.__TEST=1; window.__Q='high'; window.__DPR=1;")
    full_url = f"{url}/index.html?district=airport&test=1&q=high" + ("&winter" if winter else "&autumn")
    print(f"[CMP] loading {full_url} ...")
    t0 = time.time()
    pg.goto(full_url, timeout=120000)
    pg.wait_for_function("window.READY || window.LOADERR", timeout=180000)
    if pg.evaluate("Boolean(window.LOADERR)"):
        raise RuntimeError(f"Game failed to load: {errors}")
    pg.evaluate("document.querySelectorAll('#title, #job, #art, .hud, .t, #fps').forEach(e => e.style.display = 'none');")
    print(f"[CMP] ready in {time.time()-t0:.1f}s | errors={len(errors)}")

    if not winter:
        for v in views:
            vid = v["id"]
            pg.evaluate(
                """([x, y, eyeH, yaw, pitch]) => {
                    const g = window.game;
                    const h = g.terr.on(x, y);
                    g.setCam(x, y, h + eyeH, yaw, pitch, true);
                    g.draw(0);
                }""",
                [v["x"], v["y"], v["eyeH"], v["yaw_rad"], v["pitch_rad"]],
            )
            game_png = os.path.join(out_dir, f"{vid}_game_p{pass_num}.png")
            pg.screenshot(path=game_png)
            cmp_png = os.path.join(out_dir, f"compare_pass{pass_num}_{vid}.png")
            composite_pair(
                v["real_png"],
                game_png,
                cmp_png,
                f"YANDEX PANORAMA ({v.get('year', '2026')})  ·  {v['label']}",
                f"IN-GAME RENDER (Pass {pass_num})  ·  Irkutsk Airport",
            )
            print(f"  saved {os.path.basename(cmp_png)}")

    if extra_shots:
        shots = [
            ("hero_jawa", -42, 92, 2.3, -0.25, 0.02, False, "jawa"),
            ("aerial_apron", 120, -165, 58, 1.57, -0.45, True, "jawa"),
            ("aerial_square", 110, 210, 62, -1.57, -0.48, True, "jawa"),
            ("s7_closeup", 95, -62, 6.5, 2.88, -0.08, True, "jawa"),
        ]
        tag = "winter" if winter else "autumn"
        for name, x, y, eh, yaw, pitch, hide, veh in shots:
            if winter and name not in ("hero_jawa", "aerial_square", "s7_closeup"):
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
            out_png = os.path.join(out_dir, f"airport_{tag}_{name}_p{pass_num}.png")
            pg.screenshot(path=out_png)
            print(f"  saved {os.path.basename(out_png)}")

    info = pg.evaluate("window.game.info()")
    print(f"[CMP] Airport ({'winter' if winter else 'autumn'}) info={info} errors={len(errors)}")
    for e in errors[:10]:
        print("  ", e)
    pg.close()
    return errors


def regression_libknekhta(browser, url, out_dir, pass_num):
    all_errs = []
    for season in ("autumn", "winter"):
        errs = []
        pg = browser.new_page(viewport=dict(width=1280, height=720))
        pg.on("pageerror", lambda e: errs.append(f"PAGEERR: {e}"))
        pg.on("console", lambda m: errs.append(f"CONSOLE_ERR: {m.text}") if m.type == "error" else None)
        pg.add_init_script("window.__TEST=1; window.__Q='medium'; window.__DPR=1;")
        full_url = f"{url}/index.html?test=1&q=medium&{season}"
        print(f"[REG] Karla Libknekhta 130A ({season})...")
        pg.goto(full_url, timeout=120000)
        pg.wait_for_function("window.READY || window.LOADERR", timeout=180000)
        pg.evaluate("document.querySelectorAll('#title, #job, #art, .hud, .t, #fps').forEach(e => e.style.display = 'none');")
        pg.evaluate("window.game.pose(0.016); window.game.camera(0, 1); window.game.draw(0);")
        out_png = os.path.join(out_dir, f"reg_kl_{season}_p{pass_num}.png")
        pg.screenshot(path=out_png)
        print(f"  saved {os.path.basename(out_png)} | errors={len(errs)}")
        for e in errs[:10]:
            print("  ", e)
        all_errs.extend(errs)
        pg.close()
    return all_errs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--panos", required=True)
    ap.add_argument("--url", default="http://127.0.0.1:8080")
    ap.add_argument("--pass-num", type=int, default=1)
    ap.add_argument("--winter", action="store_true")
    ap.add_argument("--regression", action="store_true")
    ap.add_argument("--only-winter", action="store_true")
    args = ap.parse_args()

    views = json.load(open(os.path.join(args.panos, "views.json")))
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
        if not args.only_winter:
            errs += capture_views(b, args.url, views, args.panos, args.pass_num, winter=False)
        if args.winter or args.only_winter:
            errs += capture_views(b, args.url, views, args.panos, args.pass_num, winter=True)
        if args.regression:
            errs += regression_libknekhta(b, args.url, args.panos, args.pass_num)
        b.close()
    print(f"\nDONE pass={args.pass_num} total_errors={len(errs)}")


if __name__ == "__main__":
    main()
