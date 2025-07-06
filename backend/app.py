from fastapi import FastAPI, UploadFile, File, Form, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from MyFacerec import MyFacerec
import numpy as np
import cv2
import sqlite3
from datetime import datetime
import zoneinfo  
import base64
import os


app = FastAPI()

# ---- CORS ----
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---- Face Recognition ----
sfr = MyFacerec()
sfr.load_encoding_images("images/")

# ---- SQLite Attendance ----
conn = sqlite3.connect("attendance.db", check_same_thread=False)
cur = conn.cursor()
# !!! เพิ่ม place_name TEXT !!!
cur.execute("""
    CREATE TABLE IF NOT EXISTS attendance (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        date TEXT,
        time TEXT,
        status TEXT,
        latitude REAL,
        longitude REAL,
        image_base64 TEXT,
        place_name TEXT
    )
""")
conn.commit()

# ---- IMAGES FOLDER MANAGEMENT ----
IMAGES_DIR = "images/"
os.makedirs(IMAGES_DIR, exist_ok=True)

@app.post("/add-image")
async def add_image(file: UploadFile = File(...), name: str = Form(...)):
    ext = os.path.splitext(file.filename)[1]
    safe_name = name.replace(" ", "_") + ext
    save_path = os.path.join(IMAGES_DIR, safe_name)
    with open(save_path, "wb") as f:
        f.write(await file.read())
    # reload face encodings after add
    sfr.load_encoding_images(IMAGES_DIR)
    return {"msg": "uploaded", "filename": safe_name}

@app.get("/all-images")
def all_images():
    images = []
    for fname in os.listdir(IMAGES_DIR):
        if fname.lower().endswith((".jpg", ".jpeg", ".png")):
            name = os.path.splitext(fname)[0]
            url = f"/image/{fname}"
            images.append({"name": name, "filename": fname, "url": url})
    return {"images": images}

@app.post("/edit-image")
def edit_image(filename: str = Form(...), new_name: str = Form(...)):
    ext = os.path.splitext(filename)[1]
    new_fname = new_name.replace(" ", "_") + ext
    src = os.path.join(IMAGES_DIR, filename)
    dst = os.path.join(IMAGES_DIR, new_fname)
    if os.path.exists(src):
        os.rename(src, dst)
        # reload face encodings after rename
        sfr.load_encoding_images(IMAGES_DIR)
        return {"msg": "renamed", "filename": new_fname}
    return {"error": "not found"}

@app.post("/delete-image")
def delete_image(filename: str = Form(...)):
    path = os.path.join(IMAGES_DIR, filename)
    if os.path.exists(path):
        os.remove(path)
        # reload face encodings after delete
        sfr.load_encoding_images(IMAGES_DIR)
        return {"msg": "deleted"}
    return {"error": "not found"}

@app.get("/image/{filename}")
def get_image(filename: str):
    path = os.path.join(IMAGES_DIR, filename)
    if os.path.exists(path):
        return FileResponse(path)
    return JSONResponse(content={"error": "File not found"}, status_code=404)

# ---- Attendance Face-rec ----
@app.get("/logs")
def get_logs():
    cur.execute("""
        SELECT name, date, time, status, latitude, longitude, image_base64, place_name
        FROM attendance ORDER BY id DESC LIMIT 100
    """)
    rows = cur.fetchall()
    logs = [
        {
            "name": r[0],
            "date": r[1],
            "time": r[2],
            "status": r[3],
            "latitude": r[4],
            "longitude": r[5],
            "image_base64": r[6],
            "place_name": r[7],
        }
        for r in rows
    ]
    return JSONResponse(content={"logs": logs})

@app.post("/check")
async def check(
    file: UploadFile = File(...),
    status: str = Form(...),  # 'IN' หรือ 'OUT'
    latitude: float = Form(...),
    longitude: float = Form(...),
    place_name: str = Form(...),  
):
    image_bytes = await file.read()
    nparr = np.frombuffer(image_bytes, np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    face_locations, face_names = sfr.detect_known_faces(frame)
    tz = zoneinfo.ZoneInfo("Asia/Bangkok")
    now = datetime.now(tz)
    date_str = now.strftime("%Y-%m-%d")
    time_str = now.strftime("%H:%M:%S")

    for loc, name in zip(face_locations, face_names):
        y1, x2, y2, x1 = [int(v) for v in loc]
        color = (0, 200, 0) if name != "Unknown" else (0, 0, 200)
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        cv2.putText(frame, name, (x1, y1-10), cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2)

    _, buffer = cv2.imencode(".jpg", frame)
    img_b64 = base64.b64encode(buffer).decode('utf-8')
    print(place_name)

    for name in face_names:
        cur.execute(
            "INSERT INTO attendance (name, date, time, status, latitude, longitude, image_base64, place_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (name, date_str, time_str, status, latitude, longitude, img_b64, place_name)
        )
    conn.commit()

    return {"msg": "OK", "img_b64": img_b64, "names": face_names}

# ========= CRUD Log =============
@app.post("/delete-log")
async def delete_log(request: Request):
    body = await request.json()
    cur.execute("""
        DELETE FROM attendance 
        WHERE name=? AND date=? AND time=? AND status=?
    """, (body["name"], body["date"], body["time"], body["status"]))
    conn.commit()
    return {"msg": "deleted"}

@app.post("/edit-log")
async def edit_log(request: Request):
    body = await request.json()
    
    cur.execute("""
        UPDATE attendance
        SET name=?, date=?, time=?, status=?, place_name=?, latitude=?, longitude=?
        WHERE name=? AND date=? AND time=? AND status=?
    """, (
        body["new"].get("name"),
        body["new"].get("date"),
        body["new"].get("time"),
        body["new"].get("status"),
        body["new"].get("place_name"),
        body["new"].get("latitude"),
        body["new"].get("longitude"),
        body["old"]["name"],
        body["old"]["date"],
        body["old"]["time"],
        body["old"]["status"],
    ))
    conn.commit()
    return {"msg": "updated"}

@app.post("/delete-all-logs")
async def delete_all_logs():
    cur.execute("DELETE FROM attendance")
    conn.commit()
    return {"msg": "all deleted"}