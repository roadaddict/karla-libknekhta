#!/usr/bin/env python3
"""Fetch real Yandex Panoramas & PastVu photos around Irkutsk Airport and project
rectilinear pinhole crops matching the game's PerspectiveCamera(58, 16/9).

Usage:
  python3 tools/pano_fetch.py --out <scratch_panos_dir> [--reproject-only] [--az-offset DEG]
"""
import argparse
import datetime
import json
import math
import os
import urllib.parse
import urllib.request
from io import BytesIO

import numpy as np
from PIL import Image, ImageDraw

# District origin for Irkutsk Airport (matches bake/geo.py & js/districts.js)
LAT0 = 52.2725
LON0 = 104.3530
COS_LAT = math.cos(math.radians(LAT0))
M_PER_DEG = 111320.0

UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"


def to_xy(lat, lon):
    return (lon - LON0) * M_PER_DEG * COS_LAT, (lat - LAT0) * M_PER_DEG


def fetch_bytes(url, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def fetch_yandex_meta(lat=None, lon=None, oid=None):
    params = {"l": "stv", "lang": "ru_RU", "origin": "userAction"}
    if oid:
        params["oid"] = oid
    else:
        params["ll"] = f"{lon:.6f},{lat:.6f}"
    url = "https://api-maps.yandex.ru/services/panoramas/1.x/?" + urllib.parse.urlencode(params)
    return json.loads(fetch_bytes(url).decode("utf-8"))


def stitch_equirect(meta, max_width=4096):
    data = meta["data"]["Data"]
    images = data["Images"]
    image_id = images["imageId"]
    ts = images.get("Tiles") or images.get("TileSize")
    if isinstance(ts, dict):
        tw, th = int(ts["width"]), int(ts["height"])
    else:
        tw, th = int(ts[0]), int(ts[1])
    zooms = images["Zooms"]
    chosen = zooms[-1]
    for z in zooms:
        if z["width"] <= max_width:
            chosen = z
            break
    level = chosen["level"]
    w, h = chosen["width"], chosen["height"]
    nx = math.ceil(w / tw)
    ny = math.ceil(h / th)
    canvas = Image.new("RGB", (nx * tw, ny * th))
    for ty in range(ny):
        for tx in range(nx):
            turl = f"https://pano.maps.yandex.net/{image_id}/{level}.{tx}.{ty}"
            try:
                tile = Image.open(BytesIO(fetch_bytes(turl, timeout=15))).convert("RGB")
                canvas.paste(tile, (tx * tw, ty * th))
            except Exception as e:
                print(f"    tile {level}.{tx}.{ty} err: {e}")
    return canvas.crop((0, 0, w, h))


def extract_origin(meta):
    data = meta["data"]["Data"]
    eq = data.get("EquirectangularProjection", {})
    orig = eq.get("Origin", [0, 0])
    # Yandex EquirectangularProjection.Origin = [az_of_left_edge_or_center, top_zenith_crop_deg]
    return float(orig[0]), float(orig[1]) if len(orig) > 1 else 0.0


def project_rectilinear(eq_img, target_az_deg, pitch_deg, origin_az_deg, origin_top_deg=0.0,
                        out_w=1280, out_h=720, vfov_deg=58.0, center_at_origin=True):
    """Project Yandex equirectangular (possibly top/bottom cropped) to rectilinear pinhole."""
    arr = np.asarray(eq_img, dtype=np.float32)
    eh, ew, _ = arr.shape
    span_el = (eh / (ew / 2.0)) * 180.0
    # Wait: in Yandex, Origin[1] is the polar angle from zenith (top crop) when small (<45)
    # e.g., ew=3584, eh=1375 -> span_el=138.2°, 90 - 138.2/2 = 20.9° matches Origin[1]=20.908!
    el_top = 90.0 - origin_top_deg

    vfov = math.radians(vfov_deg)
    fy = (out_h / 2.0) / math.tan(vfov / 2.0)
    fx = fy

    xs = (np.arange(out_w, dtype=np.float32) + 0.5 - out_w / 2.0) / fx
    ys = (out_h / 2.0 - (np.arange(out_h, dtype=np.float32) + 0.5)) / fy
    gx, gy = np.meshgrid(xs, ys)
    gz = np.ones_like(gx)

    cp, sp = math.cos(math.radians(pitch_deg)), math.sin(math.radians(pitch_deg))
    ry = gy * cp + gz * sp
    rz = -gy * sp + gz * cp
    rx = gx

    az0 = math.radians(target_az_deg)
    ca, sa = math.cos(az0), math.sin(az0)
    east = rz * sa + rx * ca
    north = rz * ca - rx * sa
    up = ry

    norm = np.sqrt(east * east + north * north + up * up)
    az = np.degrees(np.arctan2(east, north)) % 360.0
    el = np.degrees(np.arcsin(np.clip(up / norm, -1.0, 1.0)))

    if center_at_origin:
        u = (((az - origin_az_deg + 180.0) % 360.0) / 360.0) * ew
    else:
        u = (((az - origin_az_deg) % 360.0) / 360.0) * ew
    v = np.clip(((el_top - el) / span_el) * eh, 0, eh - 1.001)

    u0 = np.floor(u).astype(np.int32) % ew
    u1 = (u0 + 1) % ew
    v0 = np.clip(np.floor(v).astype(np.int32), 0, eh - 1)
    v1 = np.clip(v0 + 1, 0, eh - 1)
    fu = (u - np.floor(u))[..., None]
    fv = (v - np.floor(v))[..., None]

    out = (
        arr[v0, u0] * (1 - fu) * (1 - fv)
        + arr[v0, u1] * fu * (1 - fv)
        + arr[v1, u0] * (1 - fu) * fv
        + arr[v1, u1] * fu * fv
    )
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def fetch_pastvu(lat, lon, dist=650, limit=12):
    params = json.dumps({"geo": [lat, lon], "distance": dist, "limit": limit})
    url = "https://pastvu.com/api2?method=photo.giveNearestPhotos&params=" + urllib.parse.quote(params)
    try:
        data = json.loads(fetch_bytes(url, timeout=20).decode("utf-8"))
        return data.get("result", {}).get("photos", [])
    except Exception as e:
        print(f"PastVu err: {e}")
        return []


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--reproject-only", action="store_true")
    ap.add_argument("--az-offset", type=float, default=0.0)
    ap.add_argument("--origin-left", action="store_true", default=True,
                    help="Treat Origin[0] as left edge u=0 (calibrated default for Yandex)")
    ap.add_argument("--center-origin", action="store_true",
                    help="Override: treat Origin[0] as center u=0.5")
    ap.add_argument("--district", default="airport", choices=["airport", "gagarina", "kirov"])
    ap.add_argument("--prefer-old", action="store_true")
    args = ap.parse_args()
    if args.center_origin:
        args.origin_left = False
    os.makedirs(args.out, exist_ok=True)
    eq_dir = os.path.join(args.out, "eq")
    os.makedirs(eq_dir, exist_ok=True)

    global LAT0, LON0, COS_LAT
    if args.district == "gagarina":
        LAT0, LON0 = 52.27664, 104.27397
        specs = [
            ("alex3_monument", "Alexander III Monument & Embankment Steps", 52.27539, 104.27733, None, None, 255.0, 4.0, "alex3"),
            ("moorish_museum", "Irkutsk Regional Museum (Moorish Castle)", 52.27539, 104.27733, None, None, 55.0, 4.0, "alex3"),
            ("white_house", "White House (ISU Library, Gagarina 24)", 52.27640, 104.27683, None, None, 72.0, 4.0, "whitehouse"),
            ("gagarina_promenade", "Gagarina Blvd Promenade & Angara River", 52.27640, 104.27683, None, None, 325.0, 1.5, "whitehouse"),
            ("embank_mid_north", "Angara Granite Embankment (mid, looking north)", 52.27946, 104.27519, None, None, 322.0, 0.5, "embank_mid"),
            ("embank_mid_south", "Angara Granite Embankment (mid, looking south)", 52.27946, 104.27519, None, None, 152.0, 0.5, "embank_mid"),
            ("glazkovsky_bridge", "Glazkovsky Bridge & Angara River", 52.28234, 104.27236, None, None, 290.0, 1.5, "glazkovsky"),
        ]
    elif args.district == "kirov":
        LAT0, LON0 = 52.28704, 104.27697
        specs = [
            ("kirov_serydom_sq", "Kirov Square Fountain & Sery Dom", 52.28789, 104.28083, None, None, 355.0, 3.0, "fountain"),
            ("kirov_angara_hotel", "Angara Hotel (Kirov Square East)", 52.28789, 104.28083, None, None, 90.0, 3.0, "fountain"),
            ("serydom_facade", "Sery Dom (Oblast Govt Palace)", 52.28886, 104.28063, None, None, 358.0, 4.0, "serydom"),
            ("spasskaya_church", "Spasskaya Church", 52.29082, 104.28154, None, None, 350.0, 7.0, "spasskaya"),
            ("polish_church", "Polish Roman Catholic Church", 52.29082, 104.28154, None, None, 65.0, 7.0, "spasskaya"),
            ("lower_embank_east", "Lower Embankment & Epiphany Cathedral", 52.29251, 104.28188, None, None, 80.0, 2.5, "lower_embank"),
            ("lower_embank_river", "Lower Embankment & Angara River", 52.29251, 104.28188, None, None, 295.0, 1.0, "lower_embank"),
        ]
    else:
        LAT0, LON0 = 52.2725, 104.3530
        specs = [
            ("intl_front", "International Terminal (Airport Square)", 52.2734, 104.3563, 52.2730, 104.3558, None, 3.0, "intl_front"),
            ("domestic_front", "Domestic Terminal (Airport Square)", 52.2733, 104.3538, 52.2725, 104.3535, None, 3.0, "domestic_front"),
            ("shiryamova_west", "ul. Shiryamova approaching Airport Square", 52.2736, 104.3510, 52.2730, 104.3545, None, 2.0, "shiryamova_west"),
            ("shiryamova_east", "ul. Shiryamova east of terminals", 52.2736, 104.3585, 52.2731, 104.3555, None, 2.0, "shiryamova_east"),
            ("arrivals_west", "Domestic Arrivals / west square", 52.2726, 104.3502, 52.2720, 104.3522, None, 2.5, "arrivals_west"),
            ("mozhayskogo", "ul. Shiryamova / Mozhayskogo junction", 52.2747, 104.3580, 52.2735, 104.3555, None, 2.0, "mozhayskogo"),
        ]
    COS_LAT = math.cos(math.radians(LAT0))

    views = []
    seen_oids = set()
    markers_seen = {}
    eq_cache = {}
    for vid, label, qlat, qlon, tlat, tlon, fixed_az, pitch, eq_key in specs:
        eq_path = os.path.join(eq_dir, f"{eq_key}.jpg")
        meta_path = os.path.join(eq_dir, f"{eq_key}.json")

        if eq_key in eq_cache:
            meta, eq = eq_cache[eq_key]
        elif (args.reproject_only or os.path.exists(eq_path)) and os.path.exists(eq_path) and os.path.exists(meta_path):
            meta = json.load(open(meta_path))
            eq = Image.open(eq_path).convert("RGB")
            eq_cache[eq_key] = (meta, eq)
        else:
            print(f"[{vid}] querying ({qlat}, {qlon})...")
            try:
                meta = fetch_yandex_meta(lat=qlat, lon=qlon)
            except Exception as e:
                print(f"  ERROR: {e}")
                continue
            d = meta.get("data", {}).get("Data", {})
            ann = meta.get("data", {}).get("Annotation", {})
            hist = ann.get("HistoricalPanoramas") or d.get("HistoricalPanoramas") or []
            oid = d.get("panoramaId")
            if hist and args.prefer_old:
                print(f"  hist: {[(h.get('name'), h.get('Connection', {}).get('oid')) for h in hist]}")
                for pref_y in ["2017", "2020", "2021", "2014"]:
                    cand = next((h for h in hist if str(h.get("name")) == pref_y), None)
                    if cand and cand.get("Connection", {}).get("oid"):
                        try:
                            meta = fetch_yandex_meta(oid=cand["Connection"]["oid"])
                            d = meta["data"]["Data"]
                            ann = meta["data"].get("Annotation", {})
                            oid = d.get("panoramaId")
                            break
                        except Exception as e:
                            print(f"  hist {pref_y} err: {e}")

            if "Images" not in d:
                print(f"  SKIP: no Images in response for {vid}")
                continue
            if oid in seen_oids:
                print(f"  NOTE: duplicate oid {oid}")
            seen_oids.add(oid)
            ts_val = d.get("timestamp")
            yr = datetime.datetime.fromtimestamp(ts_val, datetime.UTC).strftime("%Y-%m") if ts_val else "unknown"
            print(f"  oid={oid} img={d['Images']['imageId']} date={yr} origin={d.get('EquirectangularProjection', {}).get('Origin')}")
            for mk in ann.get("Markers", []):
                nm = mk.get("properties", {}).get("description") or mk.get("properties", {}).get("name")
                co = mk.get("geometry", {}).get("coordinates")
                if nm and co and nm not in markers_seen:
                    markers_seen[nm] = co
            eq = stitch_equirect(meta, max_width=4096)
            eq.save(eq_path, quality=92)
            with open(meta_path, "w") as f:
                json.dump(meta, f, ensure_ascii=False, indent=2)
            eq_cache[eq_key] = (meta, eq)

        d = meta["data"]["Data"]
        ts_val = d.get("timestamp")
        yr = datetime.datetime.fromtimestamp(ts_val, datetime.UTC).strftime("%Y") if ts_val else "2020s"
        plon, plat = d["Point"]["coordinates"][:2]
        px, py = to_xy(plat, plon)
        origin_az, origin_top = extract_origin(meta)
        if fixed_az is not None:
            target_az = fixed_az % 360.0
            tx = px + math.sin(math.radians(target_az)) * 40.0
            ty = py + math.cos(math.radians(target_az)) * 40.0
        else:
            tx, ty = to_xy(tlat, tlon)
            dx, dy = tx - px, ty - py
            target_az = math.degrees(math.atan2(dx, dy)) % 360.0
        dx, dy = tx - px, ty - py

        eq_cal = eq_path.replace(".jpg", "_cal.jpg")
        if not os.path.exists(eq_cal):
            cal = eq.resize((1440, 560)).copy()
            dr = ImageDraw.Draw(cal)
            for az in range(0, 360, 45):
                if args.origin_left:
                    u = (((az - (origin_az + args.az_offset)) % 360.0) / 360.0) * 1440
                else:
                    u = (((az - (origin_az + args.az_offset) + 180.0) % 360.0) / 360.0) * 1440
                dr.line([(u, 0), (u, 560)], fill=(255, 220, 40), width=1)
                dr.text((u + 4, 10), f"{az}°", fill=(255, 220, 40))
            cal.save(eq_cal, quality=82)

        crop = project_rectilinear(
            eq, target_az, pitch, origin_az + args.az_offset, origin_top,
            1280, 720, 58.0, center_at_origin=not args.origin_left
        )
        real_png = os.path.join(args.out, f"{vid}_real.png")
        crop.save(real_png)

        yaw_rad = math.atan2(dy, dx)
        pitch_rad = math.radians(pitch)
        views.append({
            "id": vid,
            "label": label,
            "oid": d.get("panoramaId"),
            "imageId": d.get("Images", {}).get("imageId"),
            "year": yr,
            "lat": plat,
            "lon": plon,
            "x": round(px, 2),
            "y": round(py, 2),
            "eyeH": 2.35,
            "origin_az": round(origin_az, 2),
            "origin_top": round(origin_top, 2),
            "az_offset": args.az_offset,
            "origin_left": args.origin_left,
            "target_az": round(target_az, 2),
            "target_x": round(tx, 2),
            "target_y": round(ty, 2),
            "target_h": 6.0,
            "yaw_rad": round(yaw_rad, 5),
            "pitch_rad": round(pitch_rad, 5),
            "real_png": real_png,
        })
        print(f"  saved {vid}_real.png | pos=({px:+.1f},{py:+.1f}) az={target_az:.1f}° origin_az={origin_az:.1f}°")

    with open(os.path.join(args.out, "views.json"), "w") as f:
        json.dump(views, f, ensure_ascii=False, indent=2)

    print("\nDiscovered Yandex Markers:")
    for nm, co in sorted(markers_seen.items()):
        mx, my = to_xy(co[1], co[0])
        print(f"  {nm}: ({co[1]:.6f}, {co[0]:.6f}) -> ({mx:+.1f}, {my:+.1f})")

    if not args.reproject_only:
        photos = fetch_pastvu(52.2730, 104.3555, dist=650, limit=12)
        with open(os.path.join(args.out, "pastvu.json"), "w") as f:
            json.dump(photos, f, ensure_ascii=False, indent=2)
        print(f"\nPastVu archival photos found: {len(photos)}")
        for ph in photos[:8]:
            print(f"  [{ph.get('year')}] {ph.get('title')} (dir={ph.get('dir')}) cid={ph.get('cid')}")


if __name__ == "__main__":
    main()
