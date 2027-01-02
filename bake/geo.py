#!/usr/bin/env python3
"""Reusable Irkutsk district generator: OSM + AWS Terrarium DEM + Ground SDFs + Winter GI prep.

Produces the exact 1160x1160 m district data contract expected by karla-libknekhta:
  world.json, height.bin, lawn.bin, lot.bin, m1.webp, m2.webp,
  snow.webp, lane.webp, glow.webp, winter.bin, and initial placeholder b0-b3/n2-n3.webp.

Usage:
  python3 bake/geo.py --district airport --lat 52.2725 --lon 104.3530 \
    --out data/airport --cache <scratch>/osm_airport.json --dem-cache <scratch>/dem
"""
import argparse
import json
import math
import os
import struct
import time
import urllib.parse
import urllib.request
from io import BytesIO

import cv2
import mapbox_earcut as earcut
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
from shapely.geometry import LineString, MultiLineString, Polygon, box as sbox
from shapely.ops import linemerge, polygonize, unary_union

M_PER_DEG = 111320.0
X0 = -340.0
SPAN = 1160.0
X1 = X0 + SPAN  # 820.0
HN = 465
HSTEP = 2.5
MRES = 3072
SNRES = 2320
LNRES = 1160
GLRES = 290

UA = "IrkutskDistrictBuilder/1.0 (https://github.com/roadaddict/karla-libknekhta)"
OVERPASS_URLS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

# Airport hand-crafted landmark keyword/OSM matching rules
AIRPORT_HAND_NAMES = [
    "терминал", "аэропорт иркутск", "аэровокзал", "вылет", "прилет", "прилёт",
]


def make_proj(lat0, lon0):
    cos_lat = math.cos(math.radians(lat0))
    def to_xy(lat, lon):
        return (lon - lon0) * M_PER_DEG * cos_lat, (lat - lat0) * M_PER_DEG
    def to_ll(x, y):
        return lat0 + y / M_PER_DEG, lon0 + x / (M_PER_DEG * cos_lat)
    return to_xy, to_ll


def fetch_osm(lat0, lon0, cache_path):
    if cache_path and os.path.exists(cache_path) and os.path.getsize(cache_path) > 10000:
        print(f"[OSM] using cached {cache_path}")
        return json.load(open(cache_path, "r", encoding="utf-8"))

    to_xy, to_ll = make_proj(lat0, lon0)
    s_lat, w_lon = to_ll(X0 - 140, X0 - 140)
    n_lat, e_lon = to_ll(X1 + 140, X1 + 140)
    bbox = f"{s_lat:.6f},{w_lon:.6f},{n_lat:.6f},{e_lon:.6f}"
    q = f"""[out:json][timeout:60];
(
  way["building"]({bbox});
  relation["building"]({bbox});
  way["highway"]({bbox});
  way["aeroway"]({bbox});
  node["aeroway"]({bbox});
  way["amenity"="parking"]({bbox});
  way["landuse"]({bbox});
  way["leisure"]({bbox});
  way["barrier"]({bbox});
  way["natural"="wood"]({bbox});
  node["natural"="tree"]({bbox});
  node["highway"="crossing"]({bbox});
  node["highway"="bus_stop"]({bbox});
);
out body; >; out skel qt;"""

    # Fast reliable primary: 2x2 tiled official OSM 0.6 map.json
    elems = []
    seen = set()
    xm = (w_lon + e_lon) * 0.5
    ym = (s_lat + n_lat) * 0.5
    sub_boxes = [
        (w_lon, s_lat, xm, ym),
        (xm, s_lat, e_lon, ym),
        (w_lon, ym, xm, n_lat),
        (xm, ym, e_lon, n_lat),
    ]
    ok_all = True
    for idx, (lon_a, lat_a, lon_b, lat_b) in enumerate(sub_boxes):
        api_url = f"https://api.openstreetmap.org/api/0.6/map.json?bbox={lon_a:.6f},{lat_a:.6f},{lon_b:.6f},{lat_b:.6f}"
        print(f"[OSM] fetching tile {idx+1}/4 from api.openstreetmap.org...")
        try:
            req = urllib.request.Request(api_url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=35) as r:
                d = json.loads(r.read().decode("utf-8"))
                for el in d.get("elements", []):
                    k = (el["type"], el["id"])
                    if k not in seen:
                        seen.add(k)
                        elems.append(el)
        except Exception as e:
            print(f"  WARN tile {idx+1}: {e}")
            ok_all = False
            break
    data = {"elements": elems} if (ok_all and elems) else None

    if not data:
        for attempt in range(4):
            url = OVERPASS_URLS[attempt % len(OVERPASS_URLS)]
            print(f"[OSM] fetching from {url} (attempt {attempt+1})...")
            try:
                req = urllib.request.Request(
                    url,
                    data=urllib.parse.urlencode({"data": q}).encode(),
                    headers={"User-Agent": UA},
                )
                with urllib.request.urlopen(req, timeout=70) as r:
                    raw = r.read().decode("utf-8")
                    data = json.loads(raw)
                    break
            except Exception as e:
                print(f"  WARN: {e}")
                time.sleep(3 + attempt * 2)
    if not data:
        raise RuntimeError("Failed to fetch OSM data from OSM 0.6 API and Overpass mirrors")

    if cache_path:
        os.makedirs(os.path.dirname(cache_path), exist_ok=True)
        with open(cache_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    print(f"[OSM] fetched {len(data['elements'])} elements")
    return data


def deg2num(lat, lon, z):
    lat_r = math.radians(lat)
    n = 2.0 ** z
    xt = int((lon + 180.0) / 360.0 * n)
    yt = int((1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n)
    return xt, yt


def num2deg(xt, yt, z):
    n = 2.0 ** z
    lon = xt / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * yt / n))))
    return lat, lon


def fetch_dem(lat0, lon0, dem_cache, aprons=None, blds=None, water_polys=None):
    os.makedirs(dem_cache, exist_ok=True)
    to_xy, to_ll = make_proj(lat0, lon0)
    z = 14
    lat_min, lon_min = to_ll(X0 - 40, X0 - 40)
    lat_max, lon_max = to_ll(X1 + 40, X1 + 40)
    x0t, y1t = deg2num(lat_min, lon_min, z)
    x1t, y0t = deg2num(lat_max, lon_max, z)

    tiles = {}
    for ty in range(y0t, y1t + 1):
        for tx in range(x0t, x1t + 1):
            p = os.path.join(dem_cache, f"terr_{z}_{tx}_{ty}.png")
            if not os.path.exists(p):
                url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{tx}/{ty}.png"
                print(f"[DEM] downloading {z}/{tx}/{ty}...")
                req = urllib.request.Request(url, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=25) as r:
                    open(p, "wb").write(r.read())
            arr = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
            elev = (arr[..., 0] * 256.0 + arr[..., 1] + arr[..., 2] / 256.0) - 32768.0
            tiles[(tx, ty)] = elev

    # Stitch tiles
    w_tiles = x1t - x0t + 1
    h_tiles = y1t - y0t + 1
    mosaic = np.zeros((h_tiles * 256, w_tiles * 256), dtype=np.float32)
    for (tx, ty), elev in tiles.items():
        mosaic[(ty - y0t) * 256:(ty - y0t + 1) * 256, (tx - x0t) * 256:(tx - x0t + 1) * 256] = elev

    # Bilinear sample onto 465x465 game grid (row j = south->north y, col i = west->east x)
    xs = X0 + np.arange(HN, dtype=np.float64) * HSTEP
    ys = X0 + np.arange(HN, dtype=np.float64) * HSTEP
    gx, gy = np.meshgrid(xs, ys)
    cos_lat = math.cos(math.radians(lat0))
    lons = lon0 + gx / (M_PER_DEG * cos_lat)
    lats = lat0 + gy / M_PER_DEG

    n = 2.0 ** z
    fx = (lons + 180.0) / 360.0 * n * 256.0 - x0t * 256.0
    lat_r = np.radians(lats)
    fy = (1.0 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2.0 * n * 256.0 - y0t * 256.0
    fx = np.clip(fx, 0, mosaic.shape[1] - 1.001)
    fy = np.clip(fy, 0, mosaic.shape[0] - 1.001)

    ix = np.floor(fx).astype(np.int32)
    iy = np.floor(fy).astype(np.int32)
    ax = (fx - ix).astype(np.float32)
    ay = (fy - iy).astype(np.float32)
    H = (
        mosaic[iy, ix] * (1 - ax) * (1 - ay)
        + mosaic[iy, ix + 1] * ax * (1 - ay)
        + mosaic[iy + 1, ix] * (1 - ax) * ay
        + mosaic[iy + 1, ix + 1] * ax * ay
    )
    # Smooth slight DEM noise (AWS Terrarium z14 has ~2-3m steps in flat areas)
    H = gaussian_filter(H, sigma=2.2)
    H = H - float(H.min()) + 10.0 if water_polys else H - float(H.min()) + 4.0

    # Smoothly flatten airfield aprons & terminal pads so aircraft and terminals sit flush
    if aprons:
        amask = np.zeros((HN, HN), dtype=np.uint8)
        for ap in aprons:
            pts = np.round((np.array(ap["p"], dtype=np.float64) - X0) / HSTEP).astype(np.int32)
            if len(pts) >= 3:
                cv2.fillPoly(amask, [pts], 1)
        for b in (blds or []):
            if b.get("hand"):
                pts = np.round((np.array(b["p"], dtype=np.float64) - X0) / HSTEP).astype(np.int32)
                if len(pts) >= 3:
                    cv2.fillPoly(amask, [pts], 1)
        if amask.any():
            pad_h = float(np.median(H[amask > 0]))
            amask_d = cv2.dilate(amask, np.ones((7, 7), np.uint8))
            w = gaussian_filter(amask_d.astype(np.float32), sigma=6.0)
            w = np.clip(w * 1.4, 0, 1)
            H = H * (1 - w) + pad_h * w
            print(f"[DEM] flattened apron/terminal pad to h={pad_h:.2f}m (cells={int(amask.sum())})")

    water_h = None
    if water_polys:
        wmask = np.zeros((HN, HN), dtype=np.uint8)
        for wp in water_polys:
            pts = np.round((np.array(wp["p"], dtype=np.float64) - X0) / HSTEP).astype(np.int32)
            if len(pts) >= 3:
                cv2.fillPoly(wmask, [pts], 1)
            for h_ring in wp.get("holes", []):
                hpts = np.round((np.array(h_ring, dtype=np.float64) - X0) / HSTEP).astype(np.int32)
                if len(hpts) >= 3:
                    cv2.fillPoly(wmask, [hpts], 0)
        if wmask.any():
            # Sample natural bank height along 10-30m land band adjacent to the water
            dist_land = distance_transform_edt(wmask == 0) * HSTEP
            band = (dist_land >= 8.0) & (dist_land <= 30.0)
            bank_h = float(np.median(H[band])) if band.any() else float(np.median(H[wmask == 0]))
            bank_h = max(bank_h, 9.5)
            water_h = round(bank_h - 3.6, 2)
            bed_h = max(1.5, water_h - 4.2)

            # Level the embankment promenade strip (0..22m inland) smoothly toward bank_h
            prom_w = np.clip(1.0 - np.maximum(0.0, dist_land - 4.0) / 22.0, 0.0, 1.0)
            prom_w = prom_w * prom_w * (3.0 - 2.0 * prom_w)
            prom_w = np.where(wmask > 0, 0.0, prom_w)
            H = H * (1.0 - prom_w * 0.85) + bank_h * (prom_w * 0.85)

            # Carve sharp riverbed inside wmask down to bed_h so granite walls plunge straight into deep water
            H = np.where(wmask > 0, bed_h, H)
            print(f"[DEM] carved river water={int(wmask.sum())} cells | bank_h={bank_h:.2f}m water_h={water_h:.2f}m bed_h={bed_h:.2f}m")

    print(f"[DEM] height range: {H.min():.2f}..{H.max():.2f}m")
    return (H, water_h) if water_polys is not None else H


def poly_area(pts):
    if len(pts) < 3:
        return 0.0
    a = 0.0
    for i in range(len(pts)):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % len(pts)]
        a += x1 * y2 - x2 * y1
    return 0.5 * a


def ensure_ccw(pts):
    if len(pts) > 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if poly_area(pts) < 0:
        pts = list(reversed(pts))
    return [[round(p[0], 2), round(p[1], 2)] for p in pts]


def ensure_cw(pts):
    if len(pts) > 2 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if poly_area(pts) > 0:
        pts = list(reversed(pts))
    return [[round(p[0], 2), round(p[1], 2)] for p in pts]


def clip_poly_to_world(pts, margin=12.0):
    try:
        p = Polygon(pts)
        if not p.is_valid:
            p = p.buffer(0)
        if p.is_empty:
            return []
        box = Polygon([
            (X0 + margin, X0 + margin),
            (X1 - margin, X0 + margin),
            (X1 - margin, X1 - margin),
            (X0 + margin, X1 - margin),
        ])
        inter = p.intersection(box)
        if inter.is_empty:
            return []
        if inter.geom_type == "Polygon":
            return [inter]
        if inter.geom_type == "MultiPolygon":
            return list(inter.geoms)
    except Exception:
        pass
    return []


def classify_building(tags, area, district):
    bt = tags.get("building", "yes")
    nm = (tags.get("name") or "").lower()
    st = (tags.get("addr:street") or "").lower()
    hn = (tags.get("addr:housenumber") or "").strip()
    lv_raw = tags.get("building:levels")
    lv = None
    if lv_raw:
        try:
            lv = max(1, int(round(float(str(lv_raw).split(";")[0].replace(",", ".")))))
        except Exception:
            pass

    if bt in ("garage", "garages", "shed", "carport"):
        return "garage", lv or 1, 3.0
    if bt in ("school", "kindergarten", "college", "university"):
        return "school", lv or 3, (lv or 3) * 3.4 + 0.8
    if bt in ("retail", "commercial", "supermarket", "office", "hotel"):
        l = lv or (5 if bt == "hotel" else 2)
        return ("plaster" if l >= 4 else "retail"), l, l * 3.3 + 0.8
    if bt in ("kiosk", "service", "transformer_tower"):
        return "shop", 1, 3.2
    if bt in ("hangar", "warehouse", "industrial"):
        l = lv or 2
        return "retail", l, max(7.5, l * 4.5)
    if bt in ("house", "detached", "semidetached_house", "residential", "hut", "cabin") and area < 240:
        l = lv or 1
        return ("log" if l == 1 else "wood130"), l, l * 3.1 + 0.6
    if bt in ("apartments", "dormitory"):
        l = lv or 5
        if l >= 8:
            return "panel9", l, l * 2.95 + 1.0
        if l >= 4:
            return ("brick4" if (hash(st + hn) & 1) else "panel4"), l, l * 3.0 + 0.9
        return "brick4", l, l * 3.1 + 0.8
    if tags.get("aeroway") == "terminal" or any(k in nm for k in AIRPORT_HAND_NAMES):
        l = lv or 2
        return "retail", l, l * 4.5 + 1.5
    l = lv or (2 if area > 400 else 1 if area < 120 else 3)
    s = "retail" if area > 700 else ("brick4" if l >= 4 else ("log" if area < 130 else "plaster"))
    return s, l, l * 3.1 + 0.7


def extract_osm_features(data, lat0, lon0, district, hand_ids=None):
    hand_ids = set(hand_ids or [])
    to_xy, _ = make_proj(lat0, lon0)
    nodes = {}
    ways = {}
    rels = []
    for e in data["elements"]:
        if e["type"] == "node":
            nodes[e["id"]] = to_xy(e["lat"], e["lon"])
        elif e["type"] == "way":
            ways[e["id"]] = e
        elif e["type"] == "relation":
            rels.append(e)

    def way_pts(wid):
        w = ways.get(wid)
        if not w:
            return []
        return [nodes[n] for n in w.get("nodes", []) if n in nodes]

    def in_world(pts, pad=80.0):
        return any(X0 - pad <= x <= X1 + pad and X0 - pad <= y <= X1 + pad for x, y in pts)

    # Buildings
    bld = []
    used_ways = set()
    for r in rels:
        t = r.get("tags", {})
        if "building" not in t and t.get("aeroway") != "terminal":
            continue
        outers, inners = [], []
        for m in r.get("members", []):
            if m["type"] != "way":
                continue
            pts = way_pts(m["ref"])
            if len(pts) < 4:
                continue
            if m.get("role") == "inner":
                inners.append(ensure_cw(pts))
            else:
                outers.append(pts)
                used_ways.add(m["ref"])
        for op in outers:
            if not in_world(op, 20):
                continue
            op_ccw = ensure_ccw(op)
            if len(op_ccw) < 3:
                continue
            ar = abs(poly_area(op_ccw))
            if ar < 10:
                continue
            s, l, h = classify_building(t, ar, district)
            # Clip strictly inside world? Keep only centroid in world with safe margin for Int16/city
            cx = sum(p[0] for p in op_ccw) / len(op_ccw)
            cy = sum(p[1] for p in op_ccw) / len(op_ccw)
            if not (X0 + 8 <= cx <= X1 - 8 and X0 + 8 <= cy <= X1 - 8):
                continue
            bld.append({
                "id": str(r["id"]),
                "s": s,
                "l": l,
                "h": round(h, 2),
                "p": op_ccw,
                "ho": inners,
                "a": f"{t.get('addr:street', '')}, {t.get('addr:housenumber', '')}".strip(", "),
                "n": t.get("name", ""),
                "aero": t.get("aeroway", ""),
            })

    for wid, w in ways.items():
        if wid in used_ways:
            continue
        t = w.get("tags", {})
        if "building" not in t and t.get("aeroway") != "terminal":
            continue
        pts = way_pts(wid)
        if len(pts) < 4 or not in_world(pts, 10):
            continue
        op_ccw = ensure_ccw(pts)
        if len(op_ccw) < 3:
            continue
        ar = abs(poly_area(op_ccw))
        if ar < 8:
            continue
        cx = sum(p[0] for p in op_ccw) / len(op_ccw)
        cy = sum(p[1] for p in op_ccw) / len(op_ccw)
        if not (X0 + 6 <= cx <= X1 - 6 and X0 + 6 <= cy <= X1 - 6):
            continue
        s, l, h = classify_building(t, ar, district)
        nm = (t.get("name") or "").lower()
        is_hand = str(wid) in hand_ids
        if district == "airport":
            # Mark main terminal buildings for hand-crafted architecture in js/airport.js
            if t.get("aeroway") == "terminal" or "терминал" in nm or "аэровокзал" in nm or (
                t.get("addr:street") == "улица Ширямова" and t.get("addr:housenumber") in ("13", "13Б", "13А", "13/1", "13/2", "13/3", "13/5", "13/6", "13/8")
                and ar > 300
            ):
                is_hand = True
        b = {
            "id": str(wid),
            "s": s,
            "l": l,
            "h": round(h, 2),
            "p": op_ccw,
            "ho": [],
            "a": f"{t.get('addr:street', '')}, {t.get('addr:housenumber', '')}".strip(", "),
            "n": t.get("name", ""),
        }
        if t.get("aeroway"):
            b["aero"] = t["aeroway"]
        if is_hand:
            b["hand"] = True
        bld.append(b)

    # Roads
    ROAD_W = {
        "motorway": 15.0, "trunk": 14.0, "primary": 13.5, "primary_link": 8.0,
        "secondary": 10.5, "secondary_link": 7.0, "tertiary": 8.5, "tertiary_link": 6.0,
        "unclassified": 6.5, "residential": 6.2, "living_street": 4.5, "service": 4.4,
        "footway": 2.3, "path": 1.8, "pedestrian": 4.0, "cycleway": 2.2, "steps": 2.0,
    }
    ROAD_H = {
        "motorway": "primary", "trunk": "primary", "primary": "primary", "primary_link": "secondary",
        "secondary": "secondary", "secondary_link": "tertiary", "tertiary": "tertiary", "tertiary_link": "service",
        "unclassified": "unclassified", "residential": "residential", "living_street": "service",
        "service": "service", "footway": "foot", "path": "foot", "pedestrian": "foot",
        "cycleway": "foot", "steps": "foot",
    }
    roads = []
    cross = []
    for e in data["elements"]:
        if e["type"] == "node" and e.get("tags", {}).get("highway") == "crossing":
            x, y = nodes[e["id"]]
            if X0 + 5 <= x <= X1 - 5 and X0 + 5 <= y <= X1 - 5:
                cross.append([round(x, 2), round(y, 2), 0.0])

    for wid, w in ways.items():
        t = w.get("tags", {})
        hw = t.get("highway")
        if not hw or hw not in ROAD_H:
            continue
        if t.get("area") == "yes":
            continue
        pts = way_pts(wid)
        if len(pts) < 2 or not in_world(pts, 120):
            continue
        # Remove consecutive duplicates
        clean = [[round(pts[0][0], 2), round(pts[0][1], 2)]]
        for p in pts[1:]:
            if math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 0.4:
                clean.append([round(p[0], 2), round(p[1], 2)])
        if len(clean) < 2:
            continue
        lanes = None
        if t.get("lanes"):
            try:
                lanes = int(str(t["lanes"]).split(";")[0])
            except Exception:
                pass
        w_m = ROAD_W[hw]
        if lanes and hw in ("primary", "secondary", "tertiary"):
            w_m = max(6.5, min(18.0, lanes * 3.5))
        if t.get("service") == "parking_aisle":
            w_m = 4.6
        roads.append({
            "n": t.get("name", ""),
            "h": ROAD_H[hw],
            "w": round(w_m, 2),
            "p": clean,
            "ow": t.get("oneway", ""),
            "svc": t.get("service", ""),
        })

    # Parking lots, aprons, taxiways, landuse
    lots = []
    aprons = []
    taxiways = []
    stands = []
    lawns = []
    fences = []
    trees_osm = []

    for e in data["elements"]:
        if e["type"] == "node" and e.get("tags", {}).get("natural") == "tree":
            x, y = nodes[e["id"]]
            if X0 + 5 <= x <= X1 - 5 and X0 + 5 <= y <= X1 - 5:
                trees_osm.append([x, y])

    for wid, w in ways.items():
        t = w.get("tags", {})
        pts = way_pts(wid)
        if len(pts) < 2 or not in_world(pts, 80):
            continue
        if t.get("amenity") == "parking" and len(pts) >= 4:
            lots.append(ensure_ccw(pts))
        if t.get("aeroway") == "apron" and len(pts) >= 4:
            aprons.append({"p": ensure_ccw(pts), "name": t.get("name", "")})
        elif t.get("aeroway") == "taxiway" and len(pts) >= 2:
            taxiways.append({"p": [[round(p[0], 2), round(p[1], 2)] for p in pts], "ref": t.get("ref", "")})
        elif t.get("aeroway") == "runway" and len(pts) >= 2:
            taxiways.append({"p": [[round(p[0], 2), round(p[1], 2)] for p in pts], "ref": t.get("ref", "RWY"), "rwy": 1})
        if t.get("landuse") in ("grass", "meadow", "recreation_ground", "forest") or t.get("leisure") in ("park", "garden"):
            if len(pts) >= 4:
                lawns.append(ensure_ccw(pts))
        if t.get("barrier") in ("fence", "wall") and len(pts) >= 2:
            fences.append({
                "k": "bars",
                "p": [[round(p[0], 2), round(p[1], 2)] for p in pts if X0 + 2 <= p[0] <= X1 - 2 and X0 + 2 <= p[1] <= X1 - 2],
            })

    # Compute aircraft parking stands from small named apron polygons (Стоянка №...)
    for ap in aprons:
        nm = ap.get("name", "")
        if "стоянка" in nm.lower() or "stand" in nm.lower():
            p = ap["p"]
            ar = abs(poly_area(p))
            if 200 <= ar <= 4500:
                cx = sum(q[0] for q in p) / len(p)
                cy = sum(q[1] for q in p) / len(p)
                if X0 + 30 <= cx <= X1 - 30 and X0 + 30 <= cy <= X1 - 30:
                    # Estimate long axis angle
                    pts_a = np.array(p) - [cx, cy]
                    cov = np.cov(pts_a.T)
                    vals, vecs = np.linalg.eigh(cov)
                    v = vecs[:, np.argmax(vals)]
                    ang = math.atan2(v[1], v[0])
                    stands.append({"x": round(cx, 2), "y": round(cy, 2), "a": round(ang, 3), "name": nm})

    fences = [f for f in fences if len(f["p"]) >= 2]
    return bld, roads, cross, lots, aprons, taxiways, stands, lawns, fences, trees_osm


def extract_water_features(data, lat0, lon0):
    """Extract OSM river/water polygons (ways + multipolygon relations) and east-bank embankment polyline."""
    to_xy, _ = make_proj(lat0, lon0)
    nodes = {}
    ways = {}
    rels = []
    for e in data["elements"]:
        if e["type"] == "node":
            nodes[e["id"]] = to_xy(e["lat"], e["lon"])
        elif e["type"] == "way":
            ways[e["id"]] = e
        elif e["type"] == "relation":
            rels.append(e)

    def way_pts(wid):
        w = ways.get(wid)
        if not w:
            return []
        return [nodes[n] for n in w.get("nodes", []) if n in nodes]

    def is_water_tags(t):
        return (
            t.get("natural") == "water"
            or t.get("waterway") == "riverbank"
            or t.get("water") in ("river", "lake", "reservoir", "canal", "oxbow")
        )

    clip_box = sbox(X0 - 40.0, X0 - 40.0, X1 + 40.0, X1 + 40.0)
    raw_polys = []

    # 1) Relations (e.g. Angara River multipolygons)
    for r in rels:
        t = r.get("tags", {})
        if not is_water_tags(t):
            continue
        outer_lines, inner_lines = [], []
        for m in r.get("members", []):
            if m.get("type") != "way":
                continue
            pts = way_pts(m["ref"])
            if len(pts) < 2:
                continue
            ls = LineString(pts)
            if m.get("role") == "inner":
                inner_lines.append(ls)
            else:
                outer_lines.append(ls)
        if not outer_lines:
            continue
        try:
            op = list(polygonize(unary_union(outer_lines)))
            ip = list(polygonize(unary_union(inner_lines))) if inner_lines else []
            geom = unary_union(op)
            if ip:
                geom = geom.difference(unary_union(ip))
            clipped = geom.intersection(clip_box)
            if not clipped.is_empty:
                raw_polys.append((clipped, t.get("name", "")))
        except Exception as e:
            print(f"[WATER] rel {r.get('id')} warn: {e}")

    # 2) Closed water ways
    for wid, w in ways.items():
        t = w.get("tags", {})
        if not is_water_tags(t):
            continue
        pts = way_pts(wid)
        if len(pts) < 4 or pts[0] != pts[-1]:
            continue
        try:
            p = Polygon(pts).buffer(0)
            clipped = p.intersection(clip_box)
            if not clipped.is_empty and clipped.area > 50.0:
                raw_polys.append((clipped, t.get("name", "")))
        except Exception:
            pass

    if not raw_polys:
        return [], []

    water_out = []
    # Merge all water polygons into clean non-overlapping geometry for shoreline extraction
    merged = unary_union([g for g, _ in raw_polys]).buffer(0)
    geoms = [merged] if merged.geom_type == "Polygon" else list(getattr(merged, "geoms", []))
    for g in geoms:
        if g.geom_type != "Polygon" or g.area < 80.0:
            continue
        ext = [[round(x, 2), round(y, 2)] for x, y in list(g.exterior.coords)[:-1]]
        holes = [
            [[round(x, 2), round(y, 2)] for x, y in list(hr.coords)[:-1]]
            for hr in g.interiors
            if Polygon(hr).area > 25.0
        ]
        if len(ext) >= 3:
            water_out.append({"p": ext, "holes": holes, "n": "Ангара"})

    # Extract east/south embankment shoreline (where river meets Gagarina Blvd / Lower Embankment)
    emb_segs = []
    for g in geoms:
        if g.geom_type != "Polygon" or g.area < 5000.0:
            continue
        # Ensure CCW exterior so interior (water) is on the LEFT of each directed edge (dx, dy),
        # meaning outward land normal is (dy, -dx). Keep segments facing east (nx>0.2) or south-east (ny<-0.3).
        ring = ensure_ccw(list(g.exterior.coords)[:-1])
        m = len(ring)
        for i in range(m):
            a = ring[i]
            b = ring[(i + 1) % m]
            # Skip synthetic tile-clip boundary edges near X0-40 / X1+40
            if (
                (abs(a[0] - (X0 - 40)) < 1.0 and abs(b[0] - (X0 - 40)) < 1.0)
                or (abs(a[0] - (X1 + 40)) < 1.0 and abs(b[0] - (X1 + 40)) < 1.0)
                or (abs(a[1] - (X0 - 40)) < 1.0 and abs(b[1] - (X0 - 40)) < 1.0)
                or (abs(a[1] - (X1 + 40)) < 1.0 and abs(b[1] - (X1 + 40)) < 1.0)
            ):
                continue
            dx, dy = b[0] - a[0], b[1] - a[1]
            l = math.hypot(dx, dy)
            if l < 0.5:
                continue
            nx, ny = dy / l, -dx / l
            if nx > 0.22 or ny < -0.35:
                emb_segs.append(LineString([a, b]))

    embankment = []
    if emb_segs:
        merged_l = linemerge(MultiLineString(emb_segs))
        parts = [merged_l] if merged_l.geom_type == "LineString" else list(getattr(merged_l, "geoms", []))
        if parts:
            best = max(parts, key=lambda ls: ls.length).simplify(1.2, preserve_topology=False)
            pts = [[round(x, 2), round(y, 2)] for x, y in best.coords]
            # Keep south->north (or west->east for Lower Embankment) ordering
            if len(pts) >= 2 and (pts[0][1] > pts[-1][1] and abs(pts[-1][1] - pts[0][1]) > abs(pts[-1][0] - pts[0][0])):
                pts.reverse()
            embankment = pts

    print(f"[WATER] extracted {len(water_out)} polygons | embankment shoreline={len(embankment)} pts")
    return water_out, embankment


def write_poly_bin(polys, path, z_mm=20, extra_rings=None):
    """Triangulate polygons and write exact Int16(*39) + Uint16 indices + Uint8(mm) binary format."""
    all_v = []
    all_i = []
    v_off = 0
    for poly in polys:
        if len(poly) < 3:
            continue
        try:
            p = Polygon(poly)
            if not p.is_valid:
                p = p.buffer(0)
            geoms = [p] if p.geom_type == "Polygon" else (list(p.geoms) if p.geom_type == "MultiPolygon" else [])
        except Exception:
            continue
        for g in geoms:
            if g.area < 4.0:
                continue
            ext = list(g.exterior.coords)[:-1]
            if len(ext) < 3:
                continue
            verts = np.array(ext, dtype=np.float64)
            rings = [len(verts)]
            tris = earcut.triangulate_float64(verts, np.array(rings, dtype=np.uint32))
            if len(tris) < 3 or v_off + len(verts) > 65500:
                continue
            for x, y in verts:
                all_v.append((
                    int(round(max(-32760, min(32760, x * 39.0)))),
                    int(round(max(-32760, min(32760, y * 39.0)))),
                    z_mm,
                ))
            for idx in tris:
                all_i.append(int(idx) + v_off)
            v_off += len(verts)

    n = len(all_v)
    m = len(all_i)
    xy = np.array([(v[0], v[1]) for v in all_v], dtype=np.int16).ravel() if n else np.zeros(0, np.int16)
    idx_arr = np.array(all_i, dtype=np.uint16) if m else np.zeros(0, np.uint16)
    z_arr = np.array([v[2] for v in all_v], dtype=np.uint8) if n else np.zeros(0, np.uint8)
    with open(path, "wb") as f:
        f.write(xy.tobytes())
        f.write(idx_arr.tobytes())
        f.write(z_arr.tobytes())
    return [n, m]


def build_pave_mesh(roads, bld, plazas=None):
    """Build raised sidewalk slab mesh {v, i} along primary/secondary/tertiary streets & plazas."""
    pave_polys = []
    for r in roads:
        if r["h"] in ("primary", "secondary", "tertiary") and len(r["p"]) >= 2:
            try:
                ls = LineString(r["p"])
                outer = ls.buffer(r["w"] / 2.0 + 3.2, cap_style=2, join_style=2)
                inner = ls.buffer(r["w"] / 2.0 + 0.08, cap_style=2, join_style=2)
                strip = outer.difference(inner)
                if not strip.is_empty:
                    pave_polys.append(strip)
            except Exception:
                pass
    for pl in (plazas or []):
        try:
            pave_polys.append(Polygon(pl))
        except Exception:
            pass
    if not pave_polys:
        return {"v": [], "i": []}

    # Clip to world bounds
    box = Polygon([(X0 + 2, X0 + 2), (X1 - 2, X0 + 2), (X1 - 2, X1 - 2), (X0 + 2, X1 - 2)])
    # Union & remove buildings and carriageways
    try:
        u = unary_union(pave_polys).intersection(box)
        road_cut = unary_union([
            LineString(r["p"]).buffer(r["w"] / 2.0 + 0.02, cap_style=1, join_style=1)
            for r in roads if r["h"] != "foot" and len(r["p"]) >= 2
        ])
        bld_cut = unary_union([Polygon(b["p"]).buffer(0.05) for b in bld if len(b["p"]) >= 3])
        u = u.difference(road_cut).difference(bld_cut).simplify(0.35, preserve_topology=True)
    except Exception as e:
        print(f"[PAVE] union warn: {e}")
        return {"v": [], "i": []}

    geoms = [u] if u.geom_type == "Polygon" else (list(u.geoms) if u.geom_type == "MultiPolygon" else [])
    verts_out = []
    idx_out = []
    v_off = 0
    for g in geoms:
        if g.area < 8.0:
            continue
        ext = list(g.exterior.coords)[:-1]
        if len(ext) < 3:
            continue
        all_pts = list(ext)
        rings = [len(ext)]
        for hole in g.interiors:
            hc = list(hole.coords)[:-1]
            if len(hc) >= 3:
                all_pts.extend(hc)
                rings.append(rings[-1] + len(hc))
        arr = np.array(all_pts, dtype=np.float64)
        tris = earcut.triangulate_float64(arr, np.array(rings, dtype=np.uint32))
        if len(tris) < 3:
            continue
        for x, y in arr:
            verts_out.extend([round(float(x), 2), round(float(y), 2), 0.13])
        for t in tris:
            idx_out.append(int(t) + v_off)
        v_off += len(arr)
    return {"v": verts_out, "i": idx_out}


def build_walk_graph(roads):
    """Build connected pedestrian walk graph {n, e} along footways & major road sidewalks."""
    node_map = {}
    nodes = []
    edges = []

    def get_node(x, y):
        key = (int(round(x / 3.0)), int(round(y / 3.0)))
        if key not in node_map:
            node_map[key] = len(nodes)
            nodes.append([round(x, 2), round(y, 2)])
        return node_map[key]

    for r in roads:
        if r["h"] not in ("foot", "residential", "tertiary", "secondary", "primary"):
            continue
        pts = [p for p in r["p"] if X0 + 8 <= p[0] <= X1 - 8 and X0 + 8 <= p[1] <= X1 - 8]
        if len(pts) < 2:
            continue
        off = 0.0 if r["h"] == "foot" else (r["w"] / 2.0 + 1.6)
        sides = [0.0] if off == 0.0 else [off, -off]
        for s in sides:
            shifted = []
            for i, p in enumerate(pts):
                a = pts[max(0, i - 1)]
                b = pts[min(len(pts) - 1, i + 1)]
                l = math.hypot(b[0] - a[0], b[1] - a[1]) or 1.0
                nx, ny = -(b[1] - a[1]) / l, (b[0] - a[0]) / l
                shifted.append([round(p[0] + nx * s, 2), round(p[1] + ny * s, 2)])
            # Split into segments <= 45m
            cur = [shifted[0]]
            for p in shifted[1:]:
                if math.hypot(p[0] - cur[-1][0], p[1] - cur[-1][1]) < 0.5:
                    continue
                cur.append(p)
                seg_l = sum(math.hypot(cur[k][0] - cur[k - 1][0], cur[k][1] - cur[k - 1][1]) for k in range(1, len(cur)))
                if seg_l >= 35.0:
                    a_id = get_node(*cur[0])
                    b_id = get_node(*cur[-1])
                    if a_id != b_id and seg_l > 1.0:
                        edges.append([a_id, b_id, cur, 0, round(seg_l, 1)])
                    cur = [cur[-1]]
            if len(cur) >= 2:
                seg_l = sum(math.hypot(cur[k][0] - cur[k - 1][0], cur[k][1] - cur[k - 1][1]) for k in range(1, len(cur)))
                a_id = get_node(*cur[0])
                b_id = get_node(*cur[-1])
                if a_id != b_id and seg_l > 1.0:
                    edges.append([a_id, b_id, cur, 0, round(seg_l, 1)])
    return {"n": nodes, "e": edges}


def build_kerbs_and_marks(roads):
    kerb = []
    kerbL = []
    marks = []
    cross_out = []
    for r in roads:
        if r["h"] not in ("primary", "secondary", "tertiary") or len(r["p"]) < 2:
            continue
        pts = r["p"]
        hw = r["w"] / 2.0
        for s in (-1.0, 1.0):
            line = []
            for i, p in enumerate(pts):
                a = pts[max(0, i - 1)]
                b = pts[min(len(pts) - 1, i + 1)]
                l = math.hypot(b[0] - a[0], b[1] - a[1]) or 1.0
                nx, ny = -(b[1] - a[1]) / l, (b[0] - a[0]) / l
                x, y = p[0] + nx * (hw + 0.08) * s, p[1] + ny * (hw + 0.08) * s
                if X0 + 4 <= x <= X1 - 4 and X0 + 4 <= y <= X1 - 4:
                    line.append([round(x, 2), round(y, 2)])
            if len(line) >= 2:
                kerb.append(line)
        # Dashed centerline markings along main roads
        for i in range(1, len(pts)):
            ax, ay = pts[i - 1]
            bx, by = pts[i]
            l = math.hypot(bx - ax, by - ay)
            if l < 2.0:
                continue
            ang = math.atan2(by - ay, bx - ax)
            d = 2.0
            while d + 2.5 < l:
                mx = ax + (bx - ax) * (d / l)
                my = ay + (by - ay) * (d / l)
                if X0 + 6 <= mx <= X1 - 6 and X0 + 6 <= my <= X1 - 6:
                    if r["h"] == "primary":
                        # Double solid-ish / dashed yellow-white median hint
                        nx, ny = -math.sin(ang) * 0.14, math.cos(ang) * 0.14
                        marks.append([round(mx + nx, 2), round(my + ny, 2), round(ang, 4), 2.8, 0.12, 0])
                        marks.append([round(mx - nx, 2), round(my - ny, 2), round(ang, 4), 2.8, 0.12, 0])
                    else:
                        marks.append([round(mx, 2), round(my, 2), round(ang, 4), 2.4, 0.12, 0])
                d += 7.0
    return kerb, kerbL, marks, cross_out


def build_lanes(roads, district):
    """Build smooth continuous traffic & trolleybus wire polylines."""
    if district == "airport":
        # Stitch primary street (улица Ширямова) west -> east across the map
        sh_segs = [r["p"] for r in roads if r.get("n") == "улица Ширямова" and r["h"] == "primary"]
        # Fallback: any primary road
        if not sh_segs:
            sh_segs = [r["p"] for r in roads if r["h"] == "primary"]
        # Order segments west-to-east and merge close endpoints
        pts = []
        for s in sh_segs:
            pts.extend(s)
        # Filter to single east-west carriageway (average y along x bins of 25m)
        bins = {}
        for x, y in pts:
            if X0 - 30 <= x <= X1 + 30:
                bk = int(round(x / 35.0))
                bins.setdefault(bk, []).append((x, y))
        main = []
        for bk in sorted(bins.keys()):
            arr = np.array(bins[bk])
            # Take northern carriageway or median
            mx, my = float(np.median(arr[:, 0])), float(np.median(arr[:, 1]))
            main.append([round(mx, 2), round(my, 2)])
        # Build trolleybus wire line slightly north of Shiryamova median
        sv = [[p[0], round(p[1] + 0.0, 2)] for p in main]
        return {"kl": [], "sv": sv, "kn": [], "main": main, "loop": []}
    return {"kl": [], "sv": [], "kn": [], "main": [], "loop": []}


def rasterize_masks(roads, lots, aprons, taxiways, bld, trees, out_dir):
    """Generate m1.webp (3072x3072) and m2.webp (3072x3072) exact SDF masks."""
    scale = MRES / SPAN
    def px(pts):
        return np.round((np.array(pts, dtype=np.float64) - X0) * scale).astype(np.int32)

    road_bin = np.zeros((MRES, MRES), dtype=np.uint8)
    side_bin = np.zeros((MRES, MRES), dtype=np.uint8)
    apron_bin = np.zeros((MRES, MRES), dtype=np.uint8)
    bld_bin = np.zeros((MRES, MRES), dtype=np.uint8)
    canopy = np.zeros((MRES, MRES), dtype=np.float32)

    # Roads & parking lots -> road_bin
    for lot in lots:
        p = px(lot)
        if len(p) >= 3:
            cv2.fillPoly(road_bin, [p], 1)
    for r in roads:
        p = px(r["p"])
        if len(p) < 2:
            continue
        if r["h"] == "foot":
            wpx = max(2, int(round(r["w"] * scale)))
            cv2.polylines(side_bin, [p], False, 1, thickness=wpx, lineType=cv2.LINE_AA)
        else:
            wpx = max(3, int(round(r["w"] * scale)))
            cv2.polylines(road_bin, [p], False, 1, thickness=wpx, lineType=cv2.LINE_AA)
            if r["h"] in ("primary", "secondary", "tertiary"):
                swpx = max(4, int(round((r["w"] + 6.4) * scale)))
                cv2.polylines(side_bin, [p], False, 1, thickness=swpx, lineType=cv2.LINE_AA)

    # Airport apron & taxiways -> apron_bin (m1.b -> concrete apron slabs!)
    for ap in aprons:
        p = px(ap["p"])
        if len(p) >= 3:
            cv2.fillPoly(apron_bin, [p], 1)
    for tx in taxiways:
        p = px(tx["p"])
        if len(p) >= 2:
            wpx = max(6, int(round((45.0 if tx.get("rwy") else 18.0) * scale)))
            cv2.polylines(apron_bin, [p], False, 1, thickness=wpx)

    # Buildings -> bld_bin
    for b in bld:
        p = px(b["p"])
        if len(p) >= 3:
            cv2.fillPoly(bld_bin, [p], 1)

    # Canopy shade
    for x, y, k, sc in trees:
        r_m = 2.0 * sc if k in (3, 9) else 4.2 * sc
        cx, cy = int(round((x - X0) * scale)), int(round((y - X0) * scale))
        rad = max(2, int(round(r_m * scale)))
        if 0 <= cx < MRES and 0 <= cy < MRES:
            cv2.circle(canopy, (cx, cy), rad, 0.72, -1)
    canopy = gaussian_filter(canopy, sigma=3.5)

    def sdf_u8(mask_bin, max_d=4.0):
        # positive inside, negative outside -> encoded as (d/8 + 0.5)
        din = distance_transform_edt(mask_bin > 0) / scale
        dout = distance_transform_edt(mask_bin == 0) / scale
        sd = din - dout
        return np.round(np.clip(sd / 8.0 + 0.5, 0.0, 1.0) * 255).astype(np.uint8)

    m1 = np.dstack([sdf_u8(road_bin), sdf_u8(side_bin), sdf_u8(apron_bin)])
    dist_bld = distance_transform_edt(bld_bin == 0) / scale
    m2_g = np.round(np.clip(dist_bld / 6.0, 0.0, 1.0) * 255).astype(np.uint8)
    m2_b = np.round(np.clip(canopy, 0.0, 1.0) * 255).astype(np.uint8)
    m2 = np.dstack([np.zeros((MRES, MRES), dtype=np.uint8), m2_g, m2_b])

    # Save (flipY=false in Three.js -> row 0 = south y=-340)
    Image.fromarray(m1).save(os.path.join(out_dir, "m1.webp"), quality=88, method=4)
    Image.fromarray(m2).save(os.path.join(out_dir, "m2.webp"), quality=88, method=4)
    print("[MASKS] saved m1.webp, m2.webp (3072x3072)")
    return road_bin, side_bin, apron_bin, bld_bin


def build_winter_files(roads, aprons, bld, poles, trees, terr_h, out_dir):
    """Generate snow.webp, lane.webp, glow.webp, and winter.bin with real 2D raycast lamp occlusion."""
    # 1. snow.webp (2320x2320)
    sscale = SNRES / SPAN
    def spx(pts):
        return np.round((np.array(pts, dtype=np.float64) - X0) * sscale).astype(np.int32)

    rm = np.zeros((SNRES, SNRES), dtype=np.uint8)
    main_m = np.zeros((SNRES, SNRES), dtype=np.uint8)
    ap_m = np.zeros((SNRES, SNRES), dtype=np.uint8)
    for r in roads:
        p = spx(r["p"])
        if len(p) < 2:
            continue
        if r["h"] != "foot":
            wpx = max(2, int(round(r["w"] * sscale)))
            cv2.polylines(rm, [p], False, 1, thickness=wpx)
            if r["h"] in ("primary", "secondary"):
                cv2.polylines(main_m, [p], False, 1, thickness=wpx)
        else:
            cv2.polylines(rm, [p], False, 1, thickness=max(2, int(round(r["w"] * sscale))))
    for ap in aprons:
        p = spx(ap["p"])
        if len(p) >= 3:
            cv2.fillPoly(ap_m, [p], 1)

    d_road = distance_transform_edt(rm == 0) / sscale
    d_in_road = distance_transform_edt(rm > 0) / sscale
    # Snow depth: deep banks beside road (0.65m), flat lawns (0.42m), ploughed streets (0.04m), apron (0.06m)
    depth = np.full((SNRES, SNRES), 0.42, dtype=np.float32)
    bank = np.exp(-((d_road - 1.3) / 1.4) ** 2) * 0.40
    depth += bank
    depth = np.where(rm > 0, np.clip(0.03 + 0.08 * np.exp(-d_in_road / 1.2), 0.02, 0.2), depth)
    depth = np.where(ap_m > 0, 0.06, depth)
    depth = gaussian_filter(depth, sigma=1.2)

    trampled = np.clip((rm > 0).astype(np.float32) * 0.95 + (ap_m > 0).astype(np.float32) * 0.85 + np.exp(-d_road / 1.5) * 0.55, 0, 1)
    worn = np.clip((main_m > 0).astype(np.float32) * 0.85 + (rm > 0).astype(np.float32) * 0.35 + (ap_m > 0).astype(np.float32) * 0.55, 0, 1)
    snow = np.dstack([
        np.round(np.clip(np.sqrt(depth / 2.2), 0, 1) * 255).astype(np.uint8),
        np.round(trampled * 255).astype(np.uint8),
        np.round(worn * 255).astype(np.uint8),
    ])
    Image.fromarray(snow).save(os.path.join(out_dir, "snow.webp"), quality=86, method=4)

    # 2. lane.webp (1160x1160): R=(lat*10+128)/255, G=main_road_mask, B=kerb_dist/10.2
    ln_main = np.zeros((LNRES, LNRES), dtype=np.uint8)
    ln_lat = np.full((LNRES, LNRES), 128.0, dtype=np.float32)
    for r in roads:
        if r["h"] not in ("primary", "secondary"):
            continue
        pts = r["p"]
        hw = r["w"] / 2.0
        for i in range(1, len(pts)):
            ax, ay = pts[i - 1]
            bx, by = pts[i]
            l = math.hypot(bx - ax, by - ay)
            if l < 0.5:
                continue
            p0 = (int(round(ax - X0)), int(round(ay - X0)))
            p1 = (int(round(bx - X0)), int(round(by - X0)))
            cv2.line(ln_main, p0, p1, 255, thickness=max(2, int(round(r["w"]))))
            # Local signed lateral offset rasterization inside bbox
            x0b = max(0, int(min(ax, bx) - X0 - hw - 2))
            x1b = min(LNRES, int(max(ax, bx) - X0 + hw + 3))
            y0b = max(0, int(min(ay, by) - X0 - hw - 2))
            y1b = min(LNRES, int(max(ay, by) - X0 + hw + 3))
            if x1b <= x0b or y1b <= y0b:
                continue
            gx, gy = np.meshgrid(np.arange(x0b, x1b) + X0, np.arange(y0b, y1b) + X0)
            ux, uy = (bx - ax) / l, (by - ay) / l
            dx, dy = gx - ax, gy - ay
            t = np.clip(dx * ux + dy * uy, 0, l)
            dist = np.hypot(dx - ux * t, dy - uy * t)
            lat = -dx * uy + dy * ux
            sel = dist <= hw + 1.5
            ln_lat[y0b:y1b, x0b:x1b] = np.where(sel, np.clip(lat * 10.0 + 128.0, 0, 255), ln_lat[y0b:y1b, x0b:x1b])

    d_kerb = distance_transform_edt(ln_main > 0)
    lane = np.dstack([
        np.round(np.clip(ln_lat, 0, 255)).astype(np.uint8),
        ln_main,
        np.round(np.clip(d_kerb / 10.2, 0, 1) * 255).astype(np.uint8),
    ])
    Image.fromarray(lane).save(os.path.join(out_dir, "lane.webp"), quality=88, method=4)

    # 3. Build lamp list L from poles (+ terminal floodlights)
    lamps = []
    posts = []
    for row in poles:
        for p in row:
            x, y, a, k = p
            lx = x + math.cos(a) * 1.5
            ly = y + math.sin(a) * 1.5
            z = 10.2 if k == 2 else 9.0
            rad = 32.0 if k == 2 else 28.0
            col = 3 if k == 2 else 0  # cool flood vs warm sodium
            lamps.append([round(lx, 2), round(ly, 2), z, rad, col, 1.0, round(x, 2), round(y, 2)])
            posts.append([round(x, 2), round(y, 2)])

    # Cap lamps to 420 so winter.bin stays compact & shader lookup stays fast
    lamps = lamps[:420]
    posts = posts[:420]

    # 4. glow.webp (290x290)
    glow = np.zeros((GLRES, GLRES, 3), dtype=np.float32)
    gscale = GLRES / SPAN
    C_LAMP = np.array([[1.0, 0.62, 0.29], [1.0, 0.70, 0.40], [1.0, 0.74, 0.40], [0.80, 0.92, 1.0]], dtype=np.float32)
    for lx, ly, z, rad, col, intensity, *_ in lamps:
        gx, gy = int(round((lx - X0) * gscale)), int(round((ly - X0) * gscale))
        if 0 <= gx < GLRES and 0 <= gy < GLRES:
            glow[gy, gx] += C_LAMP[col] * (0.9 * intensity)
    glow = gaussian_filter(glow, sigma=(3.5, 3.5, 0))
    glow_u8 = np.round(np.clip(np.sqrt(glow * 0.45), 0, 1) * 255).astype(np.uint8)
    Image.fromarray(glow_u8).save(os.path.join(out_dir, "glow.webp"), quality=86, method=4)

    # 5. winter.bin: grid (145x145x4) + raycast occlusion (nL x 512 x 2)
    cs = 145
    S_ANG = 512
    nL = len(lamps)
    gi = np.zeros((cs, cs, 4), dtype=np.uint16)
    if nL > 0:
        L_arr = np.array([[l[0], l[1], l[3], l[5]] for l in lamps], dtype=np.float32)
        cx = X0 + (np.arange(cs, dtype=np.float32) + 0.5) * 8.0
        cy = X0 + (np.arange(cs, dtype=np.float32) + 0.5) * 8.0
        for j in range(cs):
            dy = L_arr[:, 1][None, :] - cy[j]
            dx = L_arr[:, 0][None, :] - cx[:, None]
            d2 = dx * dx + dy * dy
            r2 = L_arr[:, 2][None, :] ** 2
            inside = d2 < r2
            score = np.where(inside, L_arr[:, 3][None, :] / (d2 + 12.0), -1.0)
            top = np.argsort(-score, axis=1)[:, :4]
            for i in range(cs):
                for slot in range(4):
                    idx = top[i, slot]
                    if score[i, idx] > 0:
                        gi[j, i, slot] = idx + 1  # 1-based!

    # Rasterize buildings at 1m for fast 2D shadow raycast
    occ = np.zeros((LNRES, LNRES), dtype=np.uint8)
    for b in bld:
        pts = np.round(np.array(b["p"], dtype=np.float64) - X0).astype(np.int32)
        if len(pts) >= 3:
            cv2.fillPoly(occ, [pts], 1)

    sh = np.full((nL, S_ANG, 2), 255, dtype=np.uint8)
    if nL > 0:
        ang = np.arange(S_ANG, dtype=np.float32) / S_ANG * (2.0 * math.pi)
        # Shader uses: u = fract(atan(l.z, -l.x)/(2pi)) where l = lamp - p
        # => p - lamp direction is (-l.x, -l.z) in Three.js -> (cos(a), -sin(a)) in (x, y)
        dx_a = np.cos(ang)
        dy_a = -np.sin(ang)
        for k, l in enumerate(lamps):
            lx, ly, _, rad = l[0], l[1], l[2], l[3]
            steps = np.linspace(1.2, rad, 48, dtype=np.float32)
            px = np.clip(np.round(lx - X0 + dx_a[:, None] * steps[None, :]).astype(np.int32), 0, LNRES - 1)
            py = np.clip(np.round(ly - X0 + dy_a[:, None] * steps[None, :]).astype(np.int32), 0, LNRES - 1)
            hits = occ[py, px] > 0
            any_h = hits.any(axis=1)
            first_i = np.argmax(hits, axis=1)
            dist = np.where(any_h, steps[first_i], rad)
            sh[k, :, 0] = np.round(np.clip(dist / rad, 0, 1) * 255).astype(np.uint8)

    header = json.dumps({
        "posts": posts,
        "n": cs,
        "S": S_ANG,
        "PW": [360, 44],
        "L": lamps,
        "heaps": [],
        "trails": [],
    }, separators=(",", ":")).encode("utf-8")
    if len(header) % 4:
        header += b" " * (4 - (len(header) % 4))
    with open(os.path.join(out_dir, "winter.bin"), "wb") as f:
        f.write(struct.pack("<I", len(header)))
        f.write(header)
        f.write(gi.tobytes())
        f.write(sh.tobytes())
    print(f"[WINTER] saved snow/lane/glow/winter.bin ({nL} lamps)")


def write_placeholder_gi(out_dir):
    """Write neutral open-sky placeholder GI maps so the game boots for Embree export."""
    b0_path = os.path.join(out_dir, "b0.webp")
    if os.path.exists(b0_path):
        return
    N = HN
    b0 = np.full((2320, 2320), 210, dtype=np.uint8)
    Image.fromarray(np.dstack([b0, b0, b0])).save(b0_path, quality=80)
    b1 = np.zeros((N * 2, N * 4, 3), dtype=np.uint8)
    b1[..., 0] = 200  # sky visibility
    b1[..., 1] = 128
    b1[..., 2] = 190  # upward sky dir
    b2 = np.full((N * 2, N * 4, 3), 90, dtype=np.uint8)
    b3 = np.full((N * 2, N * 4, 3), 128, dtype=np.uint8)
    n2 = np.full((N * 2, N * 4, 3), 48, dtype=np.uint8)
    n3 = np.full((N * 2, N * 4, 3), 128, dtype=np.uint8)
    for fn, arr in [("b1.webp", b1), ("b2.webp", b2), ("b3.webp", b3), ("n2.webp", n2), ("n3.webp", n3)]:
        Image.fromarray(arr).save(os.path.join(out_dir, fn), lossless=True)
    print("[GI] wrote initial placeholder b0-b3/n2-n3.webp (will be overwritten by Embree bake)")


def populate_street_furniture(roads, bld, aprons, lots, trees_osm, district, water_polys=None):
    """Generate street lamp poles, trees, and parked cars keeping clear of roads, aprons, and water."""
    rng = np.random.default_rng(42)

    # Spatial check helper using fast CV2 masks at 1m resolution
    occ_road = np.zeros((LNRES, LNRES), dtype=np.uint8)
    occ_bld = np.zeros((LNRES, LNRES), dtype=np.uint8)
    occ_apron = np.zeros((LNRES, LNRES), dtype=np.uint8)
    occ_water = np.zeros((LNRES, LNRES), dtype=np.uint8)
    for r in roads:
        if r["h"] == "foot":
            continue
        p = np.round(np.array(r["p"]) - X0).astype(np.int32)
        if len(p) >= 2:
            cv2.polylines(occ_road, [p], False, 1, thickness=max(3, int(round(r["w"] + 2.0))))
    for b in bld:
        p = np.round(np.array(b["p"]) - X0).astype(np.int32)
        if len(p) >= 3:
            cv2.fillPoly(occ_bld, [p], 1)
    for ap in aprons:
        p = np.round(np.array(ap["p"]) - X0).astype(np.int32)
        if len(p) >= 3:
            cv2.fillPoly(occ_apron, [p], 1)
    for wp in (water_polys or []):
        p = np.round(np.array(wp["p"]) - X0).astype(np.int32)
        if len(p) >= 3:
            cv2.fillPoly(occ_water, [p], 1)
        for hr in wp.get("holes", []):
            hp = np.round(np.array(hr) - X0).astype(np.int32)
            if len(hp) >= 3:
                cv2.fillPoly(occ_water, [hp], 0)
    if occ_water.any():
        occ_water = cv2.dilate(occ_water, np.ones((5, 5), np.uint8))

    def clear_spot(x, y, pad=0):
        ix, iy = int(round(x - X0)), int(round(y - X0))
        if ix < 6 or iy < 6 or ix >= LNRES - 6 or iy >= LNRES - 6:
            return False
        if pad == 0:
            return not (occ_road[iy, ix] or occ_bld[iy, ix] or occ_apron[iy, ix] or occ_water[iy, ix])
        return not (
            occ_road[iy - pad:iy + pad + 1, ix - pad:ix + pad + 1].any()
            or occ_bld[iy - pad:iy + pad + 1, ix - pad:ix + pad + 1].any()
            or occ_apron[iy - pad:iy + pad + 1, ix - pad:ix + pad + 1].any()
            or occ_water[iy - pad:iy + pad + 1, ix - pad:ix + pad + 1].any()
        )

    # Lamp poles along primary/secondary/tertiary roads
    poles = []
    for r in roads:
        if r["h"] not in ("primary", "secondary", "tertiary") or len(r["p"]) < 2:
            continue
        row = []
        pts = r["p"]
        off = r["w"] / 2.0 + 1.1
        dist_acc = 0.0
        spacing = 36.0 if r["h"] == "primary" else 42.0
        for i in range(1, len(pts)):
            ax, ay = pts[i - 1]
            bx, by = pts[i]
            l = math.hypot(bx - ax, by - ay)
            if l < 1.0:
                continue
            ux, uy = (bx - ax) / l, (by - ay) / l
            nx, ny = -uy, ux
            while dist_acc < l:
                px = ax + ux * dist_acc + nx * off
                py = ay + uy * dist_acc + ny * off
                if X0 + 12 <= px <= X1 - 12 and X0 + 12 <= py <= X1 - 12:
                    if not occ_bld[int(py - X0), int(px - X0)]:
                        ang = math.atan2(-ny, -nx)
                        row.append([round(px, 2), round(py, 2), round(ang, 3), 2 if r["h"] == "primary" else 1])
                dist_acc += spacing
            dist_acc -= l
        if row:
            poles.append(row)

    # Trees: OSM trees + street-side birches/maples/rowans/blue spruces
    trees = []
    for x, y in trees_osm:
        if clear_spot(x, y, 1):
            k = int(rng.choice([0, 1, 2, 4, 5, 7]))
            trees.append([round(x, 2), round(y, 2), k, round(float(rng.uniform(0.75, 1.18)), 2)])
    # Plant neat avenue trees along primary/secondary/residential streets
    for r in roads:
        if r["h"] not in ("primary", "secondary", "tertiary", "residential"):
            continue
        pts = r["p"]
        off = r["w"] / 2.0 + 4.4
        sp = 19.0 if r["h"] in ("primary", "secondary") else 24.0
        for s in (-1.0, 1.0):
            acc = float(rng.uniform(2, sp))
            for i in range(1, len(pts)):
                ax, ay = pts[i - 1]
                bx, by = pts[i]
                l = math.hypot(bx - ax, by - ay)
                if l < 1.0:
                    continue
                ux, uy = (bx - ax) / l, (by - ay) / l
                nx, ny = -uy * s, ux * s
                while acc < l:
                    tx = ax + ux * acc + nx * off
                    ty = ay + uy * acc + ny * off
                    if clear_spot(tx, ty, 2):
                        k = int(rng.choice([1, 2, 7, 0, 5] if r["h"] == "primary" else [0, 1, 2, 4, 5, 6]))
                        trees.append([round(tx, 2), round(ty, 2), k, round(float(rng.uniform(0.75, 1.15)), 2)])
                    acc += sp + float(rng.uniform(-4, 6))
                acc -= l

    # Deduplicate trees within 5m
    dedup = []
    grid = {}
    for t in trees:
        gk = (int(t[0] // 5), int(t[1] // 5))
        too_close = False
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for o in grid.get((gk[0] + di, gk[1] + dj), []):
                    if math.hypot(o[0] - t[0], o[1] - t[1]) < 4.5:
                        too_close = True
                        break
        if not too_close:
            grid.setdefault(gk, []).append(t)
            dedup.append(t)
    trees = dedup[:950]

    # Parked cars inside OSM parking lots
    CAR_KINDS = ["mark2", "chaser", "corolla", "tercel", "passat", "passat2", "e34", "vaz8", "volga", "gazel"]
    cars = []
    for lot in lots:
        try:
            poly = Polygon(lot)
            if poly.area < 80:
                continue
            minx, miny, maxx, maxy = poly.bounds
            step_x, step_y = 3.0, 6.4
            x = minx + 2.2
            while x < maxx - 2.0 and len(cars) < 160:
                y = miny + 3.0
                while y < maxy - 2.5 and len(cars) < 160:
                    if X0 + 15 <= x <= X1 - 15 and X0 + 15 <= y <= X1 - 15:
                        from shapely.geometry import Point
                        if poly.contains(Point(x, y)) and rng.random() < 0.58:
                            if not occ_bld[int(y - X0), int(x - X0)]:
                                k = str(rng.choice(CAR_KINDS))
                                cars.append([round(x, 2), round(y, 2), round(float(math.pi / 2), 3), k, int(rng.integers(0, 6))])
                    y += step_y
                x += step_x
        except Exception:
            pass

    return poles, trees, cars


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--district", required=True)
    ap.add_argument("--lat", type=float, required=True)
    ap.add_argument("--lon", type=float, required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--cache", required=True)
    ap.add_argument("--dem-cache", required=True)
    ap.add_argument("--hand-ids", default="", help="Comma-separated OSM building IDs marked hand=True")
    args = ap.parse_args()
    hand_ids = [s.strip() for s in args.hand_ids.split(",") if s.strip()]

    os.makedirs(args.out, exist_ok=True)
    data = fetch_osm(args.lat, args.lon, args.cache)
    bld, roads, cross, lots, aprons, taxiways, stands, lawns, fences, trees_osm = extract_osm_features(
        data, args.lat, args.lon, args.district, hand_ids=hand_ids
    )
    water, embankment = extract_water_features(data, args.lat, args.lon)
    print(f"[GEN] buildings={len(bld)} (hand={sum(1 for b in bld if b.get('hand'))}) roads={len(roads)} aprons={len(aprons)} stands={len(stands)} lots={len(lots)} fences={len(fences)} water={len(water)} emb={len(embankment)}")

    if water:
        H, water_h = fetch_dem(args.lat, args.lon, args.dem_cache, aprons=aprons, blds=bld, water_polys=water)
    else:
        H = fetch_dem(args.lat, args.lon, args.dem_cache, aprons=aprons, blds=bld)
        water_h = None
    np.round(np.clip(H, 0, None) * 200.0).astype(np.uint16).tofile(os.path.join(args.out, "height.bin"))

    pave = build_pave_mesh(roads, bld)
    lawn_meta = write_poly_bin(lawns, os.path.join(args.out, "lawn.bin"), z_mm=18)
    lot_meta = write_poly_bin(lots, os.path.join(args.out, "lot.bin"), z_mm=24)
    walk = build_walk_graph(roads)
    kerb, kerbL, marks, _ = build_kerbs_and_marks(roads)
    lanes = build_lanes(roads, args.district)
    poles, trees, cars = populate_street_furniture(roads, bld, aprons, lots, trees_osm, args.district, water_polys=water)

    # Save world.json
    world = {
        "b": [X0, X0, X1, X1],
        "bld": bld,
        "roads": roads,
        "kerb": kerb,
        "kerbL": kerbL,
        "kerbG": [],
        "pave": pave,
        "lawn": lawn_meta,
        "lot": lot_meta,
        "walk": walk,
        "gardens": [],
        "cross": cross,
        "marks": marks,
        "trees": trees,
        "cars": cars,
        "fences": fences,
        "poles": poles,
        "dele": [],
        "lanes": lanes,
        "apron": aprons,
        "taxi": taxiways,
        "stands": stands,
    }
    if water:
        world["water"] = water
        world["water_h"] = water_h
        world["embankment"] = embankment
    wpath = os.path.join(args.out, "world.json")
    with open(wpath, "w", encoding="utf-8") as f:
        json.dump(world, f, ensure_ascii=False, separators=(",", ":"))
    print(f"[GEN] wrote {wpath} ({os.path.getsize(wpath)//1024} KB)")

    rasterize_masks(roads, lots, aprons, taxiways, bld, trees, args.out)
    build_winter_files(roads, aprons, bld, poles, trees, H, args.out)
    write_placeholder_gi(args.out)

    # Print key landmarks for districts.js
    print("\n=== KEY NAMED BUILDINGS ===")
    for b in bld:
        if b.get("hand") or b.get("aero") or b.get("n"):
            cx = sum(p[0] for p in b["p"]) / len(b["p"])
            cy = sum(p[1] for p in b["p"]) / len(b["p"])
            if b.get("hand") or any(k in (b.get("n") or "").lower() for k in ["белый", "музей", "драм", "ангара", "востсиб", "спасск", "богоявл", "костёл", "костел", "правительств", "гагарин", "библиот"]):
                print(f"  id={b['id']} hand={bool(b.get('hand'))} ({cx:+.1f},{cy:+.1f}) h={b['h']}m l={b['l']} a='{b['a']}' n='{b['n']}'")
    if stands:
        print("\n=== AIRCRAFT STANDS ===")
        for st in stands[:12]:
            print(f"  {st['name']}: ({st['x']:+.1f},{st['y']:+.1f}) a={st['a']:.2f}")
    if embankment:
        print(f"\n=== EMBANKMENT SHORELINE ({len(embankment)} pts) ===")
        print("  start:", embankment[0], "mid:", embankment[len(embankment) // 2], "end:", embankment[-1])


if __name__ == "__main__":
    main()
