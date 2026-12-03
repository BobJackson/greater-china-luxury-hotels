#!/usr/bin/env python3
"""
Fetch, filter, deduplicate, and compress real hotel photo galleries for
src/data/hotels.json into public/images/hotels/<id>/<idx>.webp, writing the
manifest to src/data/hotel-images.json.

Usage:
  python3 scripts/fetch-hotel-images.py                  # Resume / fetch all missing
  python3 scripts/fetch-hotel-images.py --ids 362,363    # Fetch specific hotel IDs
  python3 scripts/fetch-hotel-images.py --limit 10       # Test on first 10 missing hotels
  python3 scripts/fetch-hotel-images.py --force          # Re-fetch even if already present
"""

import argparse
import concurrent.futures
import http.cookiejar
import io
import json
import re
import ssl
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
HOTELS_JSON = ROOT / "src" / "data" / "hotels.json"
MANIFEST_JSON = ROOT / "src" / "data" / "hotel-images.json"
IMAGES_DIR = ROOT / "public" / "images" / "hotels"

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/126.0.0.0 Safari/537.36"
)
WIKI_UA = "GreaterChinaLuxuryHotelsAtlas/1.0 (https://github.com/BobJackson/greater-china-luxury-hotels)"

BLOCKED_DOMAINS = (
    "vcg.com", "58pic.com", "nipic.com", "veer.com", "shutterstock.com",
    "gettyimages.", "istockphoto.com", "alamy.com", "123rf.com",
    "dreamstime.com", "quanjing.com", "hellorf.com", "ibaotu.com",
    "tukuppt.com", "699pic.com", "ooopic.com", "huiyi8.com", "pic.sogou.com",
    "zhanku", "depositphotos.com", "stock.tuchong.com", "ic.tuchong.com",
    "m.tuchong.com", "img.ixintu.com", "img95.699pic.com", "p.ssl.qhimg.com",
)

BAD_TITLE_WORDS = (
    "二维码", "公众号", "微信扫码", "地图", "位置图", "路线图", "交通图",
    "价格表", "价目表", "报价单", "优惠券", "代金券", "团购券", "套餐价",
    "菜单", "菜谱", "平面图", "户型图", "导览图", "分布图", "效果图对比",
    "表格", "清单", "汇总", "排行榜", "logo", "标志", "图标", "徽标",
    "简历", "截图", "订单", "发票", "海报", "促销", "特惠", "抢购",
    "视觉中国", "千图", "摄图", "昵图", "全景网", "包图", "图虫创意",
)

GOOD_TITLE_WORDS = (
    "酒店", "度假", "套房", "客房", "大堂", "泳池", "外观", "建筑",
    "实景", "实拍", "效果图", "设计", "奢华", "开业", "启幕", "景观", "海景",
    "江景", "湖景", "山景", "花园", "餐厅", "酒廊", "水疗", "别墅",
    "hotel", "resort", "suite", "lobby", "pool", "exterior", "rendering",
)

SCENE_TAGS = [
    (("外观", "建筑", "全景", "航拍", "夜景", "地标", "门头", "exterior", "facade", "building"), "建筑外观"),
    (("大堂", "礼宾", "公区", "中庭", "走廊", "lobby", "atrium", "lounge"), "大堂公区"),
    (("客房", "套房", "房间", "别墅", "卧室", "床", "浴缸", "room", "suite", "villa"), "客房套房"),
    (("泳池", "无边池", "水疗", "spa", "温泉", "泡池", "康体", "pool", "wellness"), "泳池水疗"),
    (("餐厅", "下午茶", "酒廊", "酒吧", "美食", "早茶", "dining", "restaurant", "bar"), "餐饮酒廊"),
    (("园林", "庭院", "花园", "露台", "湖景", "海景", "山景", "竹海", "garden", "view"), "景观视野"),
]

DEFAULT_SSL = ssl.create_default_context()


def flat_pixels(im: Image.Image):
    if hasattr(im, "get_flattened_data"):
        return list(im.get_flattened_data())
    return list(im.getdata())


def build_baidu_opener():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [
        ("User-Agent", BROWSER_UA),
        ("Accept", "application/json, text/javascript, */*; q=0.01"),
        ("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8"),
        ("Referer", "https://image.baidu.com/"),
    ]
    try:
        opener.open("https://image.baidu.com/", timeout=8).read()
    except Exception:
        pass
    return opener


def dhash(image: Image.Image, hash_size: int = 8) -> int:
    gray = image.convert("L").resize((hash_size + 1, hash_size), Image.Resampling.LANCZOS)
    pixels = flat_pixels(gray)
    bits = 0
    for row in range(hash_size):
        row_start = row * (hash_size + 1)
        for col in range(hash_size):
            bits = (bits << 1) | (1 if pixels[row_start + col] > pixels[row_start + col + 1] else 0)
    return bits


def hamming(h1: int, h2: int) -> int:
    return (h1 ^ h2).bit_count()


def infer_scene_tag(title: str, url: str) -> str:
    hay = f"{title} {url}".lower()
    for words, tag in SCENE_TAGS:
        if any(w in hay for w in words):
            return tag
    return ""


def is_blocked_url(url: str) -> bool:
    low = url.lower()
    if any(dom in low for dom in BLOCKED_DOMAINS):
        return True
    if low.endswith((".gif", ".svg", ".ico", ".bmp")):
        return True
    return False


def relevance_score(hotel: dict, title: str, url: str, meta_w: int, meta_h: int) -> float:
    low_t = (title or "").lower()
    low_u = (url or "").lower()

    if is_blocked_url(low_u):
        return -100.0
    if any(bad in low_t for bad in BAD_TITLE_WORDS):
        return -50.0

    score = 0.0
    name = hotel["name"]
    city = hotel["city"]
    brand = re.sub(r"\(.*?\)", "", hotel["brand"]).strip()

    if name.lower() in low_t:
        score += 35.0
    else:
        if brand and brand.lower() in low_t:
            score += 18.0
        if city and city.lower() in low_t:
            score += 14.0
        en_tokens = [
            t for t in re.split(r"[\s\-&,]+", hotel["en"].lower())
            if len(t) >= 4 and t not in ("hotel", "hotels", "resort", "china", "luxury")
        ]
        en_hits = sum(1 for t in en_tokens if t in low_t or t in low_u)
        score += min(20.0, en_hits * 7.0)

    good_hits = sum(1 for w in GOOD_TITLE_WORDS if w in low_t)
    score += min(12.0, good_hits * 3.0)

    if any(d in low_u for d in (
        "marriott.com", "ihg.com", "hilton.com", "ahstatic.com", "accor", "hyatt.com",
        "aman.com", "mandarinoriental", "fourseasons", "rosewoodhotels", "capellahotels",
        "peninsula.com", "jumeirah", "banyantree", "hoshinoresorts", "wikimedia.org",
        "tripcdn.com", "c-ctrip.com", "dimg04.c-ctrip.com", "ak-d.tripcdn.com",
        "qpic.cn", "mmbiz.qpic.cn", "dfcfw.com", "veimg.cn", "sohucs.com", "sinaimg.cn",
    )):
        score += 8.0

    if meta_w >= 1000 and meta_h >= 600:
        score += 10.0
    elif meta_w >= 750 and meta_h >= 450:
        score += 6.0
    if meta_h > 0:
        ratio = meta_w / meta_h
        if 1.3 <= ratio <= 1.85:
            score += 6.0
        elif 1.15 <= ratio <= 2.15:
            score += 2.0
        else:
            score -= 12.0

    return score


def analyze_image_quality(im: Image.Image) -> tuple[bool, float, str]:
    w, h = im.size
    if w < 480 or h < 300:
        return False, 0.0, "too_small"
    ratio = w / max(h, 1)
    if ratio < 1.08 or ratio > 2.30:
        return False, 0.0, "bad_aspect"

    small = im.resize((120, 80), Image.Resampling.BILINEAR)
    pixels = flat_pixels(small)
    n = len(pixels)
    near_white = sum(1 for r, g, b in pixels if r > 244 and g > 244 and b > 244)
    near_black = sum(1 for r, g, b in pixels if r < 12 and g < 12 and b < 12)
    if near_white / n > 0.34:
        return False, 0.0, "too_white"
    if near_black / n > 0.55:
        return False, 0.0, "too_black"

    # Reject framed / polaroid / sticker-bordered photos (check each outer strip independently)
    def strip_white_ratio(coords):
        return sum(
            1 for x, y in coords
            if (px := small.getpixel((x, y)))[0] > 240 and px[1] > 240 and px[2] > 240
        ) / len(coords)

    edge_ratios = [
        strip_white_ratio([(x, y) for x in range(120) for y in (0, 1)]),
        strip_white_ratio([(x, y) for x in range(120) for y in (78, 79)]),
        strip_white_ratio([(x, y) for y in range(80) for x in (0, 1)]),
        strip_white_ratio([(x, y) for y in range(80) for x in (118, 119)]),
    ]
    if sum(1 for r in edge_ratios if r > 0.45) >= 2 or sum(1 for r in edge_ratios if r > 0.28) >= 3 or max(edge_ratios) > 0.85:
        return False, 0.0, "white_frame"

    # Reject multi-panel collages with bright white interior gutters near center
    has_v_gutter = any(strip_white_ratio([(x, y) for y in range(80)]) > 0.72 for x in range(54, 66))
    has_h_gutter = any(strip_white_ratio([(x, y) for x in range(120)]) > 0.72 for y in range(34, 46))
    if has_v_gutter or has_h_gutter:
        return False, 0.0, "collage_gutter"

    sat_sum = 0.0
    for r, g, b in pixels:
        sat_sum += (max(r, g, b) - min(r, g, b)) / 255.0
    if sat_sum / n < 0.045:
        return False, 0.0, "low_color"

    edges = small.convert("L").filter(ImageFilter.FIND_EDGES)
    e_vals = flat_pixels(edges)
    mean_e = sum(e_vals) / len(e_vals)
    if mean_e < 6.0:
        return False, 0.0, "too_flat"

    q_score = min(20.0, w / 90.0) + min(10.0, mean_e / 4.0)
    if 1.33 <= ratio <= 1.85:
        q_score += 8.0
    return True, q_score, "ok"


def download_image(urls: list[str], referer: str = "") -> Image.Image | None:
    for idx, u in enumerate(urls):
        if not u or is_blocked_url(u):
            continue
        is_baidu_cdn = ".baidu.com/" in u
        timeout = 4.0 if is_baidu_cdn else 2.5
        try:
            headers = {
                "User-Agent": BROWSER_UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            }
            if referer:
                headers["Referer"] = referer
            req = urllib.request.Request(u, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout, context=DEFAULT_SSL) as resp:
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ctype or "svg" in ctype or "gif" in ctype:
                    continue
                data = resp.read(6_000_000)
                if len(data) < 7_000:
                    continue
            im = Image.open(io.BytesIO(data))
            im = ImageOps.exif_transpose(im)
            if im.mode != "RGB":
                im = im.convert("RGB")
            if im.width >= 480 and im.height >= 300:
                return im
        except Exception:
            continue
    return None


class RateLimitedSearcher:
    def __init__(self, delay: float = 0.25):
        self.delay = delay
        self.lock = threading.Lock()
        self.last_ts = 0.0
        self.count = 0
        self.opener = build_baidu_opener()

    def search_baidu(self, query: str, count: int = 24, pn: int = 0) -> list[dict]:
        with self.lock:
            self.count += 1
            if self.count % 80 == 0:
                self.opener = build_baidu_opener()
            now = time.time()
            wait = self.delay - (now - self.last_ts)
            if wait > 0:
                time.sleep(wait)
            self.last_ts = time.time()
            opener = self.opener

        url = "https://image.baidu.com/search/acjson?" + urllib.parse.urlencode({
            "tn": "resultjson_com",
            "ipn": "rj",
            "fp": "result",
            "word": query,
            "pn": pn,
            "rn": count,
        })
        for attempt in range(3):
            try:
                raw = opener.open(url, timeout=10).read().decode("utf-8", errors="ignore")
                try:
                    data = json.loads(raw, strict=False)
                except json.JSONDecodeError:
                    cleaned = re.sub(r'\\(?!["\\/bfnrtu])', r'\\\\', raw)
                    data = json.loads(cleaned, strict=False)
                items = [
                    x for x in data.get("data", [])
                    if isinstance(x, dict) and (x.get("middleURL") or x.get("hoverURL") or x.get("replaceUrl"))
                ]
                if items:
                    return items
            except Exception:
                pass
            time.sleep(0.7 + attempt * 0.8)
            opener = build_baidu_opener()
        return []


def query_wikimedia(query: str, limit: int = 8) -> list[dict]:
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrsearch": query,
        "gsrnamespace": 6,
        "gsrlimit": limit,
        "prop": "imageinfo",
        "iiprop": "url|size|mime",
        "iiurlwidth": 960,
        "format": "json",
    })
    try:
        req = urllib.request.Request(url, headers={"User-Agent": WIKI_UA})
        with urllib.request.urlopen(req, timeout=8) as r:
            d = json.loads(r.read().decode("utf-8", errors="ignore"))
        pages = d.get("query", {}).get("pages", {})
        out = []
        for p in pages.values():
            ii = (p.get("imageinfo") or [{}])[0]
            mime = ii.get("mime", "")
            if not (mime.startswith("image/jpeg") or mime.startswith("image/png") or mime.startswith("image/webp")):
                continue
            thumb = ii.get("thumburl") or ii.get("url")
            if not thumb:
                continue
            out.append({
                "title": p.get("title", "").replace("File:", ""),
                "urls": [thumb],
                "meta_w": ii.get("thumbwidth") or ii.get("width") or 0,
                "meta_h": ii.get("thumbheight") or ii.get("height") or 0,
                "referer": "https://commons.wikimedia.org/",
                "source": "wikimedia",
            })
        return out
    except Exception:
        return []


FAST_OBJ_DOMAINS = (
    "marriott.com", "ihg.com", "hilton.com", "ahstatic.com", "hyatt.com",
    "wikimedia.org", "tripcdn.com", "c-ctrip.com", "dfcfw.com", "veimg.cn",
    "hdslb.com", "sinaimg.cn", "sohucs.com", "itc.cn", "gtimg.com", "qpic.cn",
)


def extract_candidates(hotel: dict, baidu_items: list[dict]) -> list[dict]:
    cands = []
    seen_urls = set()
    for x in baidu_items:
        title = x.get("fromPageTitleEnc") or ""
        w = int(x.get("width") or 0)
        h = int(x.get("height") or 0)
        if h > 0 and (w / h < 1.05 or w / h > 2.35):
            continue
        rurls = [u.get("ObjURL") for u in (x.get("replaceUrl") or []) if isinstance(u, dict) and u.get("ObjURL")]
        obj_u = rurls[0] if rurls else None
        mid_u = x.get("middleURL") or x.get("hoverURL")
        # Prefer ObjURL first only when hosted on a fast reliable CDN; otherwise prefer fast Baidu CDN middleURL first
        urls = []
        if obj_u and any(d in obj_u.lower() for d in FAST_OBJ_DOMAINS):
            if obj_u:
                urls.append(obj_u)
            if mid_u and mid_u not in urls:
                urls.append(mid_u)
        else:
            if mid_u:
                urls.append(mid_u)
            if obj_u and obj_u not in urls:
                urls.append(obj_u)
        if not urls or urls[0] in seen_urls:
            continue
        seen_urls.add(urls[0])
        score = relevance_score(hotel, title, obj_u or urls[0], w, h)
        if score < -10:
            continue
        cands.append({
            "title": title,
            "urls": urls,
            "meta_w": w,
            "meta_h": h,
            "score": score,
            "referer": "",
            "source": "baidu",
        })
    cands.sort(key=lambda c: c["score"], reverse=True)
    return cands


def save_webp(im: Image.Image, out_path: Path, max_w: int = 760, max_h: int = 507, quality: int = 66):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    copy = im.copy()
    copy.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
    copy.save(out_path, format="WEBP", quality=quality, method=4)
    return copy.width, copy.height, out_path.stat().st_size


def process_hotel(hotel: dict, searcher: RateLimitedSearcher, max_photos: int = 4) -> dict:
    hid = hotel["id"]
    accepted = []

    def eval_cand(c):
        im = download_image(c["urls"], referer=c.get("referer", ""))
        if im is None:
            return None
        ok, q_score, _ = analyze_image_quality(im)
        if not ok:
            return None
        return {
            "im": im,
            "hash": dhash(im),
            "total_score": c["score"] + q_score,
            "title": c["title"],
            "url": c["urls"][0],
            "tag": infer_scene_tag(c["title"], c["urls"][0]),
        }

    def pick_diverse(valid_items):
        nonlocal accepted
        remaining = list(valid_items)
        while remaining and len(accepted) < max_photos:
            used_tags = {a["tag"] for a in accepted if a["tag"]}
            remaining.sort(
                key=lambda r: r["total_score"] + (8.0 if r["tag"] and r["tag"] not in used_tags else 0.0),
                reverse=True,
            )
            item = remaining.pop(0)
            if any(hamming(item["hash"], prev["hash"]) <= 13 for prev in accepted):
                continue
            accepted.append(item)

    def try_pool(pool_cands, max_try=18):
        if not pool_cands or len(accepted) >= max_photos:
            return
        batch_size = 6
        for start in range(0, min(len(pool_cands), max_try), batch_size):
            if len(accepted) >= max_photos:
                break
            batch = pool_cands[start:start + batch_size]
            with concurrent.futures.ThreadPoolExecutor(max_workers=6) as ex:
                results = list(ex.map(eval_cand, batch))
            valid = [r for r in results if r is not None]
            pick_diverse(valid)

    is_upcoming = hotel.get("status") == "upcoming"

    # Stage 1: Exact Chinese hotel name (with rendering boost for upcoming properties)
    q1 = f"{hotel['name']} 效果图" if is_upcoming else hotel["name"]
    raw1 = searcher.search_baidu(q1, count=24, pn=0)
    try_pool(extract_candidates(hotel, raw1), max_try=18)

    # Stage 2: Secondary architectural/room query if fewer than max_photos
    if len(accepted) < max_photos:
        q2 = hotel["name"] if is_upcoming else f"{hotel['name']} 客房 泳池 建筑"
        raw2 = searcher.search_baidu(q2, count=20, pn=0)
        try_pool(extract_candidates(hotel, raw2), max_try=16)

    # Stage 3: Page 2 of primary query & hotel exterior/lobby query
    if len(accepted) < max_photos:
        raw2b = searcher.search_baidu(q1, count=24, pn=24)
        try_pool(extract_candidates(hotel, raw2b), max_try=16)
    if len(accepted) < max_photos:
        q3 = f"{hotel['name']} 建筑 设计 室内" if is_upcoming else f"{hotel['name']} 外观 大堂 酒店实景"
        raw2c = searcher.search_baidu(q3, count=18, pn=0)
        try_pool(extract_candidates(hotel, raw2c), max_try=14)

    # Stage 4: English hotel name if fewer than 3 photos
    if len(accepted) < 3:
        raw3 = searcher.search_baidu(hotel["en"], count=18, pn=0)
        try_pool(extract_candidates(hotel, raw3), max_try=14)

    # Stage 5: Wikimedia Commons fallback
    if len(accepted) < 2:
        wiki_cands = query_wikimedia(hotel["en"], limit=8)
        for wc in wiki_cands:
            wc["score"] = relevance_score(hotel, wc["title"], wc["urls"][0], wc["meta_w"], wc["meta_h"]) + 10.0
        try_pool(wiki_cands, max_try=8)

    # Prefer architectural exterior / lobby / highest score as cover
    if accepted:
        best_idx = max(
            range(len(accepted)),
            key=lambda i: accepted[i]["total_score"] + (
                10.0 if accepted[i]["tag"] == "建筑外观" else (4.0 if accepted[i]["tag"] == "大堂公区" else 0.0)
            ),
        )
        if best_idx != 0:
            accepted[0], accepted[best_idx] = accepted[best_idx], accepted[0]

    hotel_dir = IMAGES_DIR / f"{hid:03d}"
    if hotel_dir.exists():
        for old in hotel_dir.glob("*.webp"):
            old.unlink()

    gallery = []
    for idx, item in enumerate(accepted, start=1):
        rel = f"images/hotels/{hid:03d}/{idx:02d}.webp"
        out_path = ROOT / "public" / rel
        w, h, _ = save_webp(item["im"], out_path)
        entry = {"src": rel, "w": w, "h": h}
        if item["tag"]:
            entry["caption"] = item["tag"]
        gallery.append(entry)

    return {
        "id": hid,
        "name": hotel["name"],
        "cover": gallery[0]["src"] if gallery else None,
        "gallery": gallery,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ids", type=str, default="", help="Comma-separated hotel IDs")
    parser.add_argument("--limit", type=int, default=0, help="Max hotels to process")
    parser.add_argument("--max-photos", type=int, default=4, help="Max photos per hotel")
    parser.add_argument("--min-keep", type=int, default=3, help="Skip cached hotels with >= min-keep photos")
    parser.add_argument("--workers", type=int, default=4, help="Concurrent hotel workers")
    parser.add_argument("--delay", type=float, default=0.28, help="Min interval between search requests")
    parser.add_argument("--force", action="store_true", help="Re-fetch even if already cached")
    args = parser.parse_args()

    hotels = json.loads(HOTELS_JSON.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST_JSON.read_text(encoding="utf-8")) if MANIFEST_JSON.exists() else {}

    target_ids = set(int(x.strip()) for x in args.ids.split(",") if x.strip()) if args.ids else None

    queue = []
    for h in hotels:
        hid_str = str(h["id"])
        if target_ids is not None and h["id"] not in target_ids:
            continue
        existing = manifest.get(hid_str)
        if not args.force and existing and len(existing.get("gallery", [])) >= args.min_keep:
            if all((ROOT / "public" / g["src"]).exists() for g in existing["gallery"]):
                continue
        queue.append(h)

    if args.limit > 0:
        queue = queue[:args.limit]

    print(f"[fetch] Total: {len(hotels)} | Queue: {len(queue)} | Cached: {len(manifest)} | Workers: {args.workers}", flush=True)
    if not queue:
        return

    searcher = RateLimitedSearcher(delay=args.delay)
    manifest_lock = threading.Lock()
    done_cnt = 0
    start_ts = time.time()

    def save_manifest():
        ordered = {str(x["id"]): manifest[str(x["id"])] for x in hotels if str(x["id"]) in manifest}
        MANIFEST_JSON.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    def worker(h):
        nonlocal done_cnt
        res = process_hotel(h, searcher, max_photos=args.max_photos)
        hid_str = str(h["id"])
        with manifest_lock:
            manifest[hid_str] = {"cover": res["cover"], "gallery": res["gallery"]}
            done_cnt += 1
            cur = done_cnt
            if cur % 10 == 0 or cur == len(queue):
                save_manifest()
        elapsed = time.time() - start_ts
        eta = (len(queue) - cur) / max(cur / max(elapsed, 0.1), 0.01)
        print(f"[{cur}/{len(queue)}] #{h['id']:03d} {h['name']} -> {len(res['gallery'])} photos (ETA {eta:.0f}s)", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
        list(ex.map(worker, queue))

    save_manifest()

    counts = {}
    for v in manifest.values():
        n = len(v.get("gallery", []))
        counts[n] = counts.get(n, 0) + 1
    print("[fetch] Done! Distribution:", dict(sorted(counts.items())), flush=True)


if __name__ == "__main__":
    main()
