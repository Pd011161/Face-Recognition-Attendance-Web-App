# app.py — Sentinel Vision (v2: editable names + Thai font support)
from fastapi import FastAPI, UploadFile, File, Form, Request, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from MyFacerec import MyFacerec
from PIL import Image, ImageDraw, ImageFont
from functools import lru_cache
import numpy as np
import cv2
import sqlite3
from datetime import datetime, timedelta
import zoneinfo
import base64
import os

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], allow_credentials=True,
    allow_methods=["*"], allow_headers=["*"],
)

sfr = MyFacerec(detector="scrfd", encoder="arcface")
IMAGES_DIR = "images/"
os.makedirs(IMAGES_DIR, exist_ok=True)

# ============================================================
#  THAI-CAPABLE FONT (cv2.putText can't render Thai)
# ============================================================
FONT_CANDIDATES = [
    # Local (bundled) — best-effort
    "fonts/NotoSansThai-Regular.ttf",
    "fonts/Sarabun-Regular.ttf",
    "./NotoSansThai-Regular.ttf",
    # macOS
    "/System/Library/Fonts/Thonburi.ttc",
    "/System/Library/Fonts/Supplemental/Ayuthaya.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    # Linux (Debian/Ubuntu — fonts-thai-tlwg, fonts-noto)
    "/usr/share/fonts/truetype/tlwg/Sarabun-Regular.ttf",
    "/usr/share/fonts/truetype/tlwg/Garuda.ttf",
    "/usr/share/fonts/truetype/tlwg/Loma.ttf",
    "/usr/share/fonts/truetype/noto/NotoSansThai-Regular.ttf",
    "/usr/share/fonts/opentype/noto/NotoSansThai-Regular.otf",
    # Windows
    "C:\\Windows\\Fonts\\tahoma.ttf",
    "C:\\Windows\\Fonts\\leelawad.ttf",
    "C:\\Windows\\Fonts\\arial.ttf",
]

_resolved_font_path = None
_font_searched = False

# Auto-download fallback (only runs once if no font found locally)
NOTO_THAI_URLS = [
    "https://github.com/google/fonts/raw/main/ofl/notosansthai/NotoSansThai%5Bwdth%2Cwght%5D.ttf",
    "https://raw.githubusercontent.com/googlefonts/noto-fonts/main/hinted/ttf/NotoSansThai/NotoSansThai-Regular.ttf",
]

def _try_download_thai_font():
    target = "fonts/NotoSansThai-Regular.ttf"
    os.makedirs("fonts", exist_ok=True)
    try:
        import urllib.request
        for url in NOTO_THAI_URLS:
            try:
                print(f"[Font] Downloading Thai font from {url} ...")
                req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
                with urllib.request.urlopen(req, timeout=15) as r, open(target, "wb") as f:
                    f.write(r.read())
                if os.path.getsize(target) > 50_000:
                    print(f"[Font] ✓ Saved to {target}")
                    return target
            except Exception as e:
                print(f"[Font] download failed: {e}")
    except Exception as e:
        print(f"[Font] urllib unavailable: {e}")
    return None


def _find_font_path():
    global _resolved_font_path, _font_searched
    if _font_searched:
        return _resolved_font_path
    _font_searched = True
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            _resolved_font_path = p
            print(f"[Font] Using: {p}")
            return p
    # Last resort: download
    dl = _try_download_thai_font()
    if dl and os.path.exists(dl):
        _resolved_font_path = dl
        return dl
    print("[Font] ⚠️  No Thai-capable font found. Labels will fall back to ASCII (Thai → '???').")
    print("[Font]    To fix manually, put 'fonts/NotoSansThai-Regular.ttf' in backend/")
    return None

@lru_cache(maxsize=16)
def _load_font(size: int):
    p = _find_font_path()
    if p is None:
        return None
    try:
        return ImageFont.truetype(p, size)
    except Exception as e:
        print(f"[Font] Load error: {e}")
        return None


# ============================================================
#  DB INIT + AUTO-MIGRATION FROM OLD SCHEMA
# ============================================================
conn = sqlite3.connect("watchlist.db", check_same_thread=False)
conn.row_factory = sqlite3.Row

def _migrate_if_needed():
    # watchlist table
    _cur = conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='watchlist'")
    if _cur.fetchone():
        _cur = conn.execute("PRAGMA table_info(watchlist)")
        cols = [r[1] for r in _cur.fetchall()]
        if "id" not in cols:
            print("[Migration] Upgrading watchlist schema: adding id PK...")
            _cur = conn.execute("ALTER TABLE watchlist RENAME TO _watchlist_old")
            _cur = conn.execute("""
                CREATE TABLE watchlist (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    danger_level TEXT DEFAULT 'medium',
                    reason TEXT DEFAULT '',
                    notes TEXT DEFAULT '',
                    photo_filename TEXT UNIQUE,
                    created_at TEXT
                )
            """)
            _cur = conn.execute("""
                INSERT INTO watchlist (name, danger_level, reason, notes, photo_filename, created_at)
                SELECT name, danger_level, reason, notes, photo_filename, created_at FROM _watchlist_old
            """)
            _cur = conn.execute("DROP TABLE _watchlist_old")
            conn.commit()
            print("[Migration] ✓ watchlist migrated")

    # alerts table — add person_id
    _cur = conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='alerts'")
    if _cur.fetchone():
        _cur = conn.execute("PRAGMA table_info(alerts)")
        cols = [r[1] for r in _cur.fetchall()]
        if "person_id" not in cols:
            print("[Migration] Adding person_id to alerts...")
            try:
                _cur = conn.execute("ALTER TABLE alerts ADD COLUMN person_id INTEGER")
                # Backfill where possible
                _cur = conn.execute("""
                    UPDATE alerts SET person_id = (
                        SELECT id FROM watchlist WHERE watchlist.name = alerts.person_name LIMIT 1
                    )
                """)
                conn.commit()
                print("[Migration] ✓ alerts migrated")
            except Exception as e:
                print(f"[Migration] alerts migration error: {e}")

_migrate_if_needed()

_cur = conn.execute("""
CREATE TABLE IF NOT EXISTS watchlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    danger_level TEXT DEFAULT 'medium',
    reason TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    photo_filename TEXT UNIQUE,
    created_at TEXT
)
""")
_cur = conn.execute("""
CREATE TABLE IF NOT EXISTS alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER,
    person_name TEXT,
    danger_level TEXT,
    reason TEXT,
    date TEXT,
    time TEXT,
    latitude REAL,
    longitude REAL,
    place_name TEXT,
    face_thumb_b64 TEXT,
    frame_b64 TEXT,
    score REAL
)
""")
conn.commit()

VALID_LEVELS = {"low", "medium", "high", "critical"}
DEDUP_WINDOW_SEC = 0 #30
_last_seen: dict = {}  # keyed by watchlist.id

# ============================================================
#  HELPERS
# ============================================================
def _clean_name(raw: str) -> str:
    if not raw: return raw
    parts = raw.strip().split(" ")
    if len(parts) >= 2:
        try:
            float(parts[-1])
            return " ".join(parts[:-1])
        except ValueError:
            return raw
    return raw


def _stem(filename: str) -> str:
    return os.path.splitext(filename)[0] if filename else ""


# Cache: photo filename stem → watchlist row
_stem_cache: dict = {}

def _rebuild_stem_cache():
    global _stem_cache
    _stem_cache = {}
    _cur = conn.execute("SELECT id, name, danger_level, reason, notes, photo_filename FROM watchlist")
    for r in _cur.fetchall():
        if r["photo_filename"]:
            stem = _stem(r["photo_filename"])
            _stem_cache[stem] = {
                "id": r["id"], "name": r["name"], "danger_level": r["danger_level"],
                "reason": r["reason"] or "", "notes": r["notes"] or "",
                "photo_filename": r["photo_filename"],
            }


def _get_by_stem(stem: str):
    return _stem_cache.get(stem)


def _get_by_id(pid: int):
    _cur = conn.execute("SELECT id, name, danger_level, reason, notes, photo_filename, created_at "
                "FROM watchlist WHERE id=?", (pid,))
    r = _cur.fetchone()
    if not r: return None
    return {
        "id": r["id"], "name": r["name"], "danger_level": r["danger_level"],
        "reason": r["reason"] or "", "notes": r["notes"] or "",
        "photo_filename": r["photo_filename"], "created_at": r["created_at"],
    }


def _reload_encodings_and_cache():
    sfr.load_encoding_images(IMAGES_DIR)
    _rebuild_stem_cache()


def _sync_watchlist_from_images():
    """Make sure every image file has a watchlist row."""
    tz = zoneinfo.ZoneInfo("Asia/Bangkok")
    now_str = datetime.now(tz).strftime("%Y-%m-%d %H:%M:%S")
    _cur = conn.execute("SELECT photo_filename FROM watchlist")
    existing = {r["photo_filename"] for r in _cur.fetchall() if r["photo_filename"]}
    for fname in os.listdir(IMAGES_DIR):
        if not fname.lower().endswith((".jpg", ".jpeg", ".png")): continue
        if fname in existing: continue
        stem = os.path.splitext(fname)[0]
        _cur = conn.execute(
            "INSERT INTO watchlist (name, danger_level, reason, notes, photo_filename, created_at) "
            "VALUES (?, 'medium', '', '', ?, ?)",
            (stem, fname, now_str)
        )
    conn.commit()


_sync_watchlist_from_images()
_reload_encodings_and_cache()


# ============================================================
#  FRAME ANNOTATION (Thai-aware via PIL)
# ============================================================
LEVEL_COLOR_RGB = {
    "critical": (239, 68, 68),   # red-500
    "high":     (249, 115, 22),  # orange-500
    "medium":   (245, 158, 11),  # amber-500
    "low":      (34, 197, 94),   # green-500
}
UNKNOWN_RGB = (148, 163, 184)    # slate-400
LEVEL_LABEL_TH = {"critical": "วิกฤต", "high": "สูง", "medium": "ปานกลาง", "low": "ต่ำ"}


def _rgb_to_bgr(rgb):
    return (rgb[2], rgb[1], rgb[0])


def _annotate(frame_bgr, detections):
    """Draw boxes + labels that support Thai characters."""
    # 1) Draw rectangles with cv2 (cheap)
    for det in detections:
        x1, y1, x2, y2 = det["box"]
        if det["is_dangerous"]:
            rgb = LEVEL_COLOR_RGB.get(det.get("danger_level") or "medium", LEVEL_COLOR_RGB["medium"])
        else:
            rgb = UNKNOWN_RGB
        cv2.rectangle(frame_bgr, (x1, y1), (x2, y2), _rgb_to_bgr(rgb), 3)

    # 2) Draw labels — use PIL if Thai font available; else cv2 fallback
    img_pil = Image.fromarray(cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB))
    draw = ImageDraw.Draw(img_pil)

    for det in detections:
        x1, y1, x2, y2 = det["box"]
        if det["is_dangerous"]:
            rgb = LEVEL_COLOR_RGB.get(det.get("danger_level") or "medium", LEVEL_COLOR_RGB["medium"])
            level_th = LEVEL_LABEL_TH.get(det.get("danger_level") or "medium", "")
            label = f"[!] {det['name']}"
            if level_th: label += f" [{level_th}]"
        else:
            rgb = UNKNOWN_RGB
            label = "Unknown"

        # Scale font with box height (readable but not overwhelming)
        bh = max(1, y2 - y1)
        font_size = int(max(14, min(32, bh * 0.11)))
        font = _load_font(font_size)

        if font is None:
            # ASCII fallback — Thai will become ???
            cv2.putText(frame_bgr, label, (x1 + 4, max(16, y1 - 6)),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, _rgb_to_bgr(rgb), 2)
            continue

        # Measure
        try:
            bbox = draw.textbbox((0, 0), label, font=font)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        except AttributeError:  # older Pillow
            tw, th = draw.textsize(label, font=font)

        pad_x, pad_y = 8, 4
        bg_top = max(0, y1 - th - pad_y * 2 - 2)
        draw.rectangle([x1, bg_top, x1 + tw + pad_x * 2, y1], fill=rgb)
        draw.text((x1 + pad_x, bg_top + pad_y - 2), label, font=font, fill=(255, 255, 255))

    # If we used PIL (font found), convert back. Otherwise frame_bgr already modified.
    if _find_font_path() is not None:
        frame_bgr = cv2.cvtColor(np.array(img_pil), cv2.COLOR_RGB2BGR)
    return frame_bgr


# ============================================================
#  WATCHLIST CRUD
# ============================================================
@app.get("/watchlist")
def list_watchlist():
    _cur = conn.execute("""
        SELECT id, name, danger_level, reason, notes, photo_filename, created_at
        FROM watchlist
        ORDER BY
            CASE danger_level
              WHEN 'critical' THEN 1 WHEN 'high' THEN 2
              WHEN 'medium' THEN 3 WHEN 'low' THEN 4 ELSE 5 END,
            name ASC
    """)
    rows = _cur.fetchall()
    # Per-person alert counts
    _cur = conn.execute("SELECT person_id, COUNT(*) as c FROM alerts WHERE person_id IS NOT NULL GROUP BY person_id")
    counts = {r["person_id"]: r["c"] for r in _cur.fetchall()}
    items = []
    for r in rows:
        items.append({
            "id": r["id"], "name": r["name"],
            "danger_level": r["danger_level"], "reason": r["reason"] or "",
            "notes": r["notes"] or "", "photo_filename": r["photo_filename"],
            "photo_url": f"/image/{r['photo_filename']}" if r["photo_filename"] else None,
            "created_at": r["created_at"],
            "alert_count": counts.get(r["id"], 0),
        })
    return {"watchlist": items}


@app.post("/watchlist")
async def add_watchlist(
    file: UploadFile = File(...),
    name: str = Form(...),
    danger_level: str = Form("medium"),
    reason: str = Form(""),
    notes: str = Form(""),
):
    if danger_level not in VALID_LEVELS:
        raise HTTPException(400, f"danger_level must be one of {VALID_LEVELS}")
    if not name.strip():
        raise HTTPException(400, "name is required")

    ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    if ext not in (".jpg", ".jpeg", ".png"): ext = ".jpg"

    tz = zoneinfo.ZoneInfo("Asia/Bangkok")
    now_str = datetime.now(tz).strftime("%Y-%m-%d %H:%M:%S")

    # Insert row first to get id — photo_filename assigned after
    _cur = conn.execute(
        "INSERT INTO watchlist (name, danger_level, reason, notes, photo_filename, created_at) "
        "VALUES (?, ?, ?, ?, NULL, ?)",
        (name.strip(), danger_level, reason, notes, now_str)
    )
    new_id = _cur.lastrowid
    fname = f"p{new_id}{ext}"
    save_path = os.path.join(IMAGES_DIR, fname)
    with open(save_path, "wb") as f:
        f.write(await file.read())
    _cur = conn.execute("UPDATE watchlist SET photo_filename=? WHERE id=?", (fname, new_id))
    conn.commit()

    _reload_encodings_and_cache()
    return {"msg": "added", "id": new_id, "name": name.strip(), "photo_filename": fname}


@app.put("/watchlist/{pid}")
async def update_watchlist(pid: int, request: Request):
    existing = _get_by_id(pid)
    if not existing:
        raise HTTPException(404, "not found")

    body = await request.json()
    danger_level = body.get("danger_level", existing["danger_level"])
    if danger_level not in VALID_LEVELS:
        raise HTTPException(400, f"danger_level must be one of {VALID_LEVELS}")

    name = body.get("name", existing["name"])
    if not name or not name.strip():
        raise HTTPException(400, "name cannot be empty")

    _cur = conn.execute(
        "UPDATE watchlist SET name=?, danger_level=?, reason=?, notes=? WHERE id=?",
        (name.strip(), danger_level,
         body.get("reason", existing["reason"]),
         body.get("notes", existing["notes"]),
         pid)
    )
    conn.commit()
    _rebuild_stem_cache()  # refresh name in cache
    return {"msg": "updated", "id": pid, "name": name.strip()}


@app.post("/watchlist/{pid}/photo")
async def replace_photo(pid: int, file: UploadFile = File(...)):
    existing = _get_by_id(pid)
    if not existing:
        raise HTTPException(404, "not found")

    # Delete old photo
    if existing["photo_filename"]:
        old = os.path.join(IMAGES_DIR, existing["photo_filename"])
        if os.path.exists(old):
            try: os.remove(old)
            except OSError: pass

    ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    if ext not in (".jpg", ".jpeg", ".png"): ext = ".jpg"
    fname = f"p{pid}{ext}"
    save_path = os.path.join(IMAGES_DIR, fname)
    with open(save_path, "wb") as f:
        f.write(await file.read())

    _cur = conn.execute("UPDATE watchlist SET photo_filename=? WHERE id=?", (fname, pid))
    conn.commit()
    _reload_encodings_and_cache()
    return {"msg": "photo replaced", "id": pid, "photo_filename": fname}


@app.delete("/watchlist/{pid}")
def delete_watchlist(pid: int):
    existing = _get_by_id(pid)
    if not existing: raise HTTPException(404, "not found")
    if existing["photo_filename"]:
        path = os.path.join(IMAGES_DIR, existing["photo_filename"])
        if os.path.exists(path):
            try: os.remove(path)
            except OSError: pass
    _cur = conn.execute("DELETE FROM watchlist WHERE id=?", (pid,))
    conn.commit()
    _reload_encodings_and_cache()
    return {"msg": "deleted"}


@app.get("/image/{filename}")
def get_image(filename: str):
    path = os.path.join(IMAGES_DIR, filename)
    if os.path.exists(path):
        return FileResponse(path)
    return JSONResponse({"error": "File not found"}, status_code=404)


# ============================================================
#  ALERTS
# ============================================================
@app.get("/alerts")
def list_alerts(
    level: str = "", name: str = "",
    date_from: str = "", date_to: str = "",
    limit: int = 200,
):
    q = ("SELECT id, person_id, person_name, danger_level, reason, date, time, "
         "latitude, longitude, place_name, face_thumb_b64, frame_b64, score "
         "FROM alerts WHERE 1=1")
    params = []
    if level and level in VALID_LEVELS:
        q += " AND danger_level=?"; params.append(level)
    if name:
        q += " AND person_name LIKE ?"; params.append(f"%{name}%")
    if date_from:
        q += " AND date>=?"; params.append(date_from)
    if date_to:
        q += " AND date<=?"; params.append(date_to)
    q += " ORDER BY id DESC LIMIT ?"
    params.append(min(max(limit, 1), 1000))
    _cur = conn.execute(q, params)
    rows = _cur.fetchall()
    alerts = [{
        "id": r["id"], "person_id": r["person_id"], "person_name": r["person_name"],
        "danger_level": r["danger_level"], "reason": r["reason"] or "",
        "date": r["date"], "time": r["time"],
        "latitude": r["latitude"], "longitude": r["longitude"], "place_name": r["place_name"],
        "face_thumb_b64": r["face_thumb_b64"], "frame_b64": r["frame_b64"], "score": r["score"],
    } for r in rows]
    return {"alerts": alerts}


@app.delete("/alerts/{alert_id}")
def delete_alert(alert_id: int):
    _cur = conn.execute("DELETE FROM alerts WHERE id=?", (alert_id,))
    conn.commit()
    return {"msg": "deleted"}


@app.post("/alerts/clear")
def clear_alerts():
    _cur = conn.execute("DELETE FROM alerts")
    conn.commit()
    return {"msg": "all cleared"}


@app.get("/stats")
def stats():
    _cur = conn.execute("SELECT COUNT(*) as c FROM watchlist"); wl = _cur.fetchone()["c"]
    _cur = conn.execute("SELECT COUNT(*) as c FROM alerts"); al = _cur.fetchone()["c"]
    _cur = conn.execute("SELECT danger_level, COUNT(*) as c FROM alerts GROUP BY danger_level")
    by_level = {r["danger_level"]: r["c"] for r in _cur.fetchall()}
    tz = zoneinfo.ZoneInfo("Asia/Bangkok")
    today = datetime.now(tz).strftime("%Y-%m-%d")
    _cur = conn.execute("SELECT COUNT(*) as c FROM alerts WHERE date=?", (today,))
    today_count = _cur.fetchone()["c"]
    return {
        "watchlist_count": wl, "alert_count": al,
        "today_count": today_count, "by_level": by_level,
        "thai_font_ok": _find_font_path() is not None,
        "pipeline": sfr.get_config(),
    }


# ============================================================
#  PIPELINE CONFIG
# ============================================================
@app.get("/pipeline-config")
def get_pipeline_config():
    return sfr.get_config()


@app.post("/pipeline-config")
async def set_pipeline_config(request: Request):
    body = await request.json()
    new_config, need_re_encode = sfr.set_config(**body)
    if need_re_encode:
        print("[Config] Encoder changed -> re-encoding...")
        sfr.load_encoding_images(IMAGES_DIR)
        _reload_encodings_and_cache()
        new_config = sfr.get_config()
    return {"msg": "ok", "config": new_config, "re_encoded": need_re_encode}


# ============================================================
#  DETECT (realtime, multi-face, Thai-safe labels)
# ============================================================
@app.post("/detect")
async def detect(
    file: UploadFile = File(...),
    latitude: float = Form(0.0),
    longitude: float = Form(0.0),
    place_name: str = Form(""),
    save_to_db: bool = Form(True),
):
    image_bytes = await file.read()
    nparr = np.frombuffer(image_bytes, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if frame is None:
        return JSONResponse({"error": "Invalid image"}, status_code=400)

    face_locations, raw_names = sfr.detect_known_faces(frame)

    tz = zoneinfo.ZoneInfo("Asia/Bangkok")
    now = datetime.now(tz)
    date_str = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")

    # Build per-detection data + crop thumbs from CLEAN frame
    detections = []
    for loc, raw in zip(face_locations, raw_names):
        y1, x2, y2, x1 = [int(v) for v in loc]
        y1c, x1c = max(0, y1), max(0, x1)
        y2c, x2c = max(0, y2), max(0, x2)
        crop = frame[y1c:y2c, x1c:x2c]
        face_b64 = ""
        if crop.size > 0:
            _, fbuf = cv2.imencode(".jpg", crop)
            face_b64 = base64.b64encode(fbuf).decode("utf-8")

        stem = _clean_name(raw)  # MyFacerec returns filename stem
        score = None
        try: score = float(raw.strip().split(" ")[-1])
        except (ValueError, IndexError): score = None

        # Look up watchlist row by stem → get current display name
        meta = _get_by_stem(stem) if stem and stem != "Unknown" else None
        is_dangerous = meta is not None

        detections.append({
            "id": meta["id"] if meta else None,
            "name": meta["name"] if meta else "Unknown",
            "is_known": is_dangerous,
            "is_dangerous": is_dangerous,
            "danger_level": meta["danger_level"] if meta else None,
            "reason": meta["reason"] if meta else "",
            "notes": meta["notes"] if meta else "",
            "score": score,
            "face_thumb_b64": face_b64,
            "box": [x1, y1, x2, y2],
        })

    # Annotate (Thai-safe)
    frame = _annotate(frame, detections)

    _, buffer = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
    frame_b64 = base64.b64encode(buffer).decode("utf-8")

    # Persist (dedup by person_id)
    new_alerts = []
    if save_to_db:
        for det in detections:
            if not det["is_dangerous"] or det["id"] is None: continue
            pid = det["id"]
            last = _last_seen.get(pid)
            if last is not None and (now - last) < timedelta(seconds=DEDUP_WINDOW_SEC):
                continue
            _last_seen[pid] = now
            _cur = conn.execute(
                "INSERT INTO alerts (person_id, person_name, danger_level, reason, date, time, "
                "latitude, longitude, place_name, face_thumb_b64, frame_b64, score) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (pid, det["name"], det["danger_level"], det["reason"],
                 date_str, time_str, latitude, longitude, place_name,
                 det["face_thumb_b64"], frame_b64, det["score"])
            )
            new_alerts.append({
                "id": _cur.lastrowid, "person_id": pid,
                "person_name": det["name"], "danger_level": det["danger_level"],
                "reason": det["reason"], "time": time_str, "date": date_str,
            })
        if new_alerts:
            conn.commit()

    return {
        "msg": "OK",
        "frame_b64": frame_b64,
        "detections": detections,
        "new_alerts": new_alerts,
        "dangerous_count": sum(1 for d in detections if d["is_dangerous"]),
        "total_faces": len(detections),
        "timestamp": time_str,
        "date": date_str,
        "timing": {
            "detect_ms": sfr.last_detect_ms,
            "encode_ms": sfr.last_encode_ms,
            "total_ms": sfr.last_total_ms,
        },
        "pipeline": {
            "detector": sfr.detector_type,
            "encoder": sfr.encoder_type,
            "tolerance": sfr.tolerance,
        },
    }


# ═════════════════════════════════════════════════════════════
# RUN
# ═════════════════════════════════════════════════════════════
if __name__ == "__main__":

    import uvicorn

    uvicorn.run(
        "app:app",
        host="0.0.0.0",
        port=8000,
        reload=True,
        log_level="info",
    )    