'use client';

import React, { useState, useRef, useEffect, ChangeEvent } from "react";

const API = "http://localhost:8000";
// const API = "https://internal-staffing-needed-harder.trycloudflare.com";

type WatchItem = {
  id: number;
  name: string;
  danger_level: "low" | "medium" | "high" | "critical";
  reason: string;
  notes: string;
  photo_filename: string | null;
  photo_url: string | null;
  created_at: string;
  alert_count: number;
};

const LEVELS: Array<WatchItem["danger_level"]> = ["critical", "high", "medium", "low"];

const LEVEL_STYLES: Record<string, { badge: string; border: string; text: string; bar: string }> = {
  critical: { badge: "bg-red-600 text-white", border: "border-red-500", text: "text-red-400", bar: "bg-red-600" },
  high:     { badge: "bg-orange-600 text-white", border: "border-orange-500", text: "text-orange-400", bar: "bg-orange-600" },
  medium:   { badge: "bg-amber-500 text-white", border: "border-amber-500", text: "text-amber-400", bar: "bg-amber-500" },
  low:      { badge: "bg-emerald-600 text-white", border: "border-emerald-500", text: "text-emerald-400", bar: "bg-emerald-600" },
};

const LEVEL_LABEL_TH: Record<string, string> = {
  critical: "วิกฤต", high: "สูง", medium: "ปานกลาง", low: "ต่ำ",
};

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchItem[]>([]);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<WatchItem | null>(null);
  const [confirmDel, setConfirmDel] = useState<WatchItem | null>(null);

  const showToast = (type: "ok" | "err", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 2500);
  };

  const fetchItems = async () => {
    try {
      const r = await fetch(`${API}/watchlist`);
      const d = await r.json();
      setItems(d.watchlist || []);
    } catch { showToast("err", "ไม่สามารถเชื่อมต่อ server"); }
  };

  useEffect(() => { fetchItems(); }, []);

  const handleDelete = async (id: number) => {
    setLoading(true);
    try {
      const r = await fetch(`${API}/watchlist/${id}`, { method: "DELETE" });
      if (r.ok) { showToast("ok", "ลบแล้ว"); await fetchItems(); }
      else showToast("err", "ลบไม่สำเร็จ");
    } finally { setLoading(false); setConfirmDel(null); }
  };

  const filtered = items.filter((i) => {
    if (levelFilter && i.danger_level !== levelFilter) return false;
    if (search && !i.name.toLowerCase().includes(search.toLowerCase()) &&
        !(i.reason || "").toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 pb-12">
      <div className="fixed inset-0 pointer-events-none opacity-[0.03]"
        style={{ backgroundImage: "linear-gradient(rgba(239,68,68,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(239,68,68,0.5) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />

      {toast && (
        <div className={`fixed top-20 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl border-2 shadow-2xl ${toast.type === "ok" ? "bg-emerald-900/90 border-emerald-500 text-emerald-200" : "bg-red-900/90 border-red-500 text-red-200"}`}>
          {toast.type === "ok" ? "✓" : "⚠"} {toast.msg}
        </div>
      )}

      <div className="relative max-w-7xl mx-auto px-4 pt-6">
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-black tracking-wider flex items-center gap-2">
              📋 <span>WATCHLIST <span className="text-red-500">MANAGEMENT</span></span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">จัดการรายชื่อบุคคลเฝ้าระวังที่ระบบจะตรวจจับ</p>
          </div>
          <button onClick={() => { setEditing(null); setShowForm(true); }}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-orange-600 text-white font-bold tracking-wide shadow-lg hover:shadow-red-500/40 hover:-translate-y-0.5 transition">
            + เพิ่มบุคคล
          </button>
        </header>

        <div className="flex flex-wrap gap-3 mb-5">
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ค้นหาชื่อ / เหตุผล..."
            className="flex-1 min-w-[200px] bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-200 placeholder-slate-500 focus:border-red-500 focus:outline-none" />
          <div className="flex gap-1 bg-slate-900 border border-slate-700 rounded-xl p-1">
            <FilterBtn active={levelFilter === ""} onClick={() => setLevelFilter("")}>ทั้งหมด</FilterBtn>
            {LEVELS.map((lv) => (
              <FilterBtn key={lv} active={levelFilter === lv} onClick={() => setLevelFilter(lv)}
                activeClass={LEVEL_STYLES[lv].bar}>
                {LEVEL_LABEL_TH[lv]}
              </FilterBtn>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl py-20 text-center text-slate-500">
            <div className="text-5xl mb-3 opacity-40">📂</div>
            <p className="text-sm">{items.length === 0 ? "ยังไม่มีบุคคลเฝ้าระวัง" : "ไม่พบรายการที่ตรงกับการค้นหา"}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((item) => {
              const st = LEVEL_STYLES[item.danger_level];
              return (
                <div key={item.id} className={`bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden hover:-translate-y-0.5 transition border-l-4 ${st.border}`}>
                  <div className="relative aspect-square bg-slate-800">
                    {item.photo_url ? (
                      <img src={`${API}${item.photo_url}`} alt={item.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full grid place-items-center text-4xl text-slate-700">👤</div>
                    )}
                    <div className={`absolute top-2 left-2 text-[10px] font-black px-2 py-1 rounded ${st.badge}`}>
                      {LEVEL_LABEL_TH[item.danger_level]}
                    </div>
                    <div className="absolute top-2 right-2 bg-black/70 backdrop-blur border border-slate-700 rounded-md px-2 py-0.5 text-[10px] font-mono text-slate-400">
                      #{item.id}
                    </div>
                    {item.alert_count > 0 && (
                      <div className="absolute bottom-2 right-2 bg-black/70 backdrop-blur border border-red-500/50 rounded-md px-2 py-0.5 text-[11px] font-mono text-red-400">
                        🚨 {item.alert_count}
                      </div>
                    )}
                  </div>
                  <div className="p-3 space-y-2">
                    <div className={`font-bold truncate ${st.text}`}>{item.name}</div>
                    <div className="text-xs text-slate-400 line-clamp-2 min-h-[2rem]">
                      {item.reason || <span className="text-slate-600 italic">— ไม่ได้ระบุเหตุผล —</span>}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button onClick={() => { setEditing(item); setShowForm(true); }}
                        className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold hover:border-blue-500 hover:text-blue-400 transition">
                        ✎ แก้ไข
                      </button>
                      <button onClick={() => setConfirmDel(item)}
                        className="flex-1 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs font-bold hover:border-red-500 hover:text-red-400 transition">
                        🗑 ลบ
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showForm && (
        <WatchlistForm editing={editing}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); fetchItems(); showToast("ok", editing ? "แก้ไขสำเร็จ" : "เพิ่มสำเร็จ"); }}
          onError={(msg) => showToast("err", msg)} />
      )}

      {confirmDel && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm grid place-items-center p-4" onClick={() => setConfirmDel(null)}>
          <div className="bg-slate-900 border-2 border-red-500 rounded-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
            <div className="text-red-500 text-4xl mb-2">⚠️</div>
            <h3 className="text-lg font-bold mb-2">ยืนยันการลบ</h3>
            <p className="text-sm text-slate-400 mb-5">ต้องการลบ <span className="text-red-400 font-bold">{confirmDel.name}</span> ออกจาก watchlist ใช่หรือไม่?</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDel(null)} className="flex-1 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800">ยกเลิก</button>
              <button onClick={() => handleDelete(confirmDel.id)} disabled={loading}
                className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50">
                {loading ? "กำลังลบ..." : "ลบ"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterBtn({ children, active, onClick, activeClass }: { children: React.ReactNode; active: boolean; onClick: () => void; activeClass?: string }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${active ? (activeClass || "bg-red-600") + " text-white shadow" : "text-slate-400 hover:text-slate-200"}`}>
      {children}
    </button>
  );
}

// ══════════════════════════════════════════════════════════
function WatchlistForm({ editing, onClose, onSaved, onError }: {
  editing: WatchItem | null;
  onClose: () => void;
  onSaved: () => void;
  onError: (msg: string) => void;
}) {
  const [name, setName] = useState(editing?.name || "");
  const [dangerLevel, setDangerLevel] = useState<WatchItem["danger_level"]>(editing?.danger_level || "medium");
  const [reason, setReason] = useState(editing?.reason || "");
  const [notes, setNotes] = useState(editing?.notes || "");
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"upload" | "webcam">("upload");
  const [preview, setPreview] = useState<string>(editing?.photo_url ? `${API}${editing.photo_url}` : "");
  const [loading, setLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [webcamReady, setWebcamReady] = useState(false);
  const [webcamError, setWebcamError] = useState<string>("");

  useEffect(() => () => {
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
  }, []);

  // Attach stream to <video> — keep retrying until videoRef is mounted
  const attachStream = (s: MediaStream, attempt = 0) => {
    if (!videoRef.current) {
      if (attempt < 20) {
        setTimeout(() => attachStream(s, attempt + 1), 50);
      } else {
        setWebcamError("ไม่พบ video element");
      }
      return;
    }
    const v = videoRef.current;
    v.srcObject = s;
    v.onloadedmetadata = () => {
      v.play().then(() => setWebcamReady(true)).catch((e) => {
        setWebcamError("เล่นวิดีโอไม่ได้: " + e.message);
      });
    };
  };

  const openWebcam = async () => {
    setWebcamError("");
    setWebcamReady(false);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
      });
      streamRef.current = s;
      attachStream(s);
    } catch (e: any) {
      const msg = e?.message || String(e);
      setWebcamError(msg);
      onError("ไม่สามารถเปิดกล้อง: " + msg);
    }
  };

  const closeWebcam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setWebcamReady(false);
    setWebcamError("");
  };

  const capturePhoto = () => {
    const v = videoRef.current, c = canvasRef.current;
    if (!v || !c) {
      onError("Video element not ready");
      return;
    }
    if (v.readyState < 2 || !v.videoWidth) {
      onError("กล้องยังไม่พร้อม รอสักครู่...");
      return;
    }
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((blob) => {
      if (!blob) {
        onError("Capture failed");
        return;
      }
      const f = new File([blob], "capture.jpg", { type: "image/jpeg" });
      setFile(f);
      setPreview(URL.createObjectURL(f));
      // Switch to upload mode so the captured photo is shown (& webcam released)
      setMode("upload");
    }, "image/jpeg", 0.9);
  };

  // Open / close stream when mode toggles
  useEffect(() => {
    if (mode === "webcam") {
      openWebcam();
    } else {
      closeWebcam();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleSubmit = async () => {
    if (!name.trim()) { onError("กรุณาใส่ชื่อ"); return; }
    setLoading(true);

    try {
      if (editing) {
        // 1) Update metadata (name + level + reason + notes)
        const r1 = await fetch(`${API}/watchlist/${editing.id}`, {
          method: "PUT", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name.trim(), danger_level: dangerLevel, reason, notes }),
        });
        if (!r1.ok) throw new Error("update failed");

        // 2) If new photo chosen, replace it
        if (file) {
          const fd = new FormData(); fd.append("file", file);
          const r2 = await fetch(`${API}/watchlist/${editing.id}/photo`, { method: "POST", body: fd });
          if (!r2.ok) throw new Error("photo replace failed");
        }
      } else {
        if (!file) { onError("กรุณาเลือกรูป"); setLoading(false); return; }
        const fd = new FormData();
        fd.append("file", file); fd.append("name", name.trim());
        fd.append("danger_level", dangerLevel); fd.append("reason", reason); fd.append("notes", notes);
        const r = await fetch(`${API}/watchlist`, { method: "POST", body: fd });
        if (!r.ok) throw new Error("add failed");
      }
      onSaved();
    } catch (e: any) {
      onError("บันทึกไม่สำเร็จ: " + (e?.message || e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm grid place-items-center p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full my-8" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-slate-800">
          <div>
            <h2 className="text-xl font-bold">{editing ? "แก้ไขบุคคลเฝ้าระวัง" : "เพิ่มบุคคลเฝ้าระวัง"}</h2>
            {editing && <p className="text-xs text-slate-500 mt-0.5">ID: #{editing.id}</p>}
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full hover:bg-slate-800 grid place-items-center">✕</button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-5">
          <div className="space-y-3">
            <div className="aspect-square bg-slate-800 rounded-xl border border-slate-700 overflow-hidden relative">
              {/* Always render video, just toggle visibility — keeps ref stable */}
              <video ref={videoRef}
                className={`w-full h-full object-cover ${mode === "webcam" ? "" : "hidden"}`}
                autoPlay muted playsInline />

              {mode === "upload" && preview && <img src={preview} alt="" className="w-full h-full object-cover" />}
              {mode === "upload" && !preview && <div className="w-full h-full grid place-items-center text-5xl text-slate-700">👤</div>}

              {mode === "webcam" && !webcamReady && !webcamError && (
                <div className="absolute inset-0 grid place-items-center bg-slate-900/80 text-slate-400 text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                    กำลังเปิดกล้อง...
                  </div>
                </div>
              )}
              {mode === "webcam" && webcamError && (
                <div className="absolute inset-0 grid place-items-center bg-slate-900/90 text-red-400 text-xs p-3 text-center">
                  ⚠️ {webcamError}
                </div>
              )}
              {mode === "webcam" && webcamReady && (
                <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-black/60 backdrop-blur rounded-full px-2 py-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-[10px] text-white font-bold">LIVE</span>
                </div>
              )}

              <canvas ref={canvasRef} className="hidden" />
            </div>
            <div className="flex gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1">
              <button onClick={() => setMode("upload")}
                className={`flex-1 py-1.5 rounded text-xs font-bold transition ${mode === "upload" ? "bg-red-600 text-white" : "text-slate-400"}`}>
                อัปโหลด
              </button>
              <button onClick={() => setMode("webcam")}
                className={`flex-1 py-1.5 rounded text-xs font-bold transition ${mode === "webcam" ? "bg-red-600 text-white" : "text-slate-400"}`}>
                กล้อง
              </button>
            </div>
            {mode === "upload" && (
              <label className="block w-full py-2 text-center rounded-lg bg-slate-800 border border-slate-700 text-xs font-bold text-slate-300 hover:border-red-500 cursor-pointer">
                {editing ? "เปลี่ยนรูป (ไม่บังคับ)" : "เลือกไฟล์"}
                <input type="file" accept="image/*" className="hidden" onChange={onFile} />
              </label>
            )}
            {mode === "webcam" && (
              <button onClick={capturePhoto} disabled={!webcamReady}
                className={`w-full py-2 rounded-lg text-xs font-bold transition ${webcamReady ? "bg-red-600 text-white hover:bg-red-700" : "bg-slate-700 text-slate-500 cursor-not-allowed"}`}>
                📸 ถ่ายภาพ
              </button>
            )}
            {editing && !file && (
              <p className="text-[11px] text-slate-500 text-center">
                เก็บรูปเดิมไว้หากไม่เลือกรูปใหม่
              </p>
            )}
          </div>

          <div className="space-y-4">
            <Field label="ชื่อ-นามสกุล *">
              <input value={name} onChange={(e) => setName(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-red-500 focus:outline-none"
                placeholder="เช่น สมชาย ใจดี" />
              {editing && <p className="text-[11px] text-slate-500 mt-1">สามารถแก้ไขชื่อได้ — ID จะคงเดิม</p>}
            </Field>

            <Field label="ระดับความอันตราย *">
              <div className="grid grid-cols-4 gap-2">
                {LEVELS.map((lv) => (
                  <button key={lv} onClick={() => setDangerLevel(lv)}
                    className={`py-2 rounded-lg text-xs font-black tracking-wide transition border-2 ${dangerLevel === lv ? LEVEL_STYLES[lv].badge + " " + LEVEL_STYLES[lv].border : "bg-slate-800 border-slate-700 text-slate-500 hover:text-slate-300"}`}>
                    {LEVEL_LABEL_TH[lv]}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="เหตุผลในการเฝ้าระวัง">
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-red-500 focus:outline-none resize-none"
                placeholder="เช่น มีหมายจับ / ประวัติก่อเหตุ / บุคคลน่าสงสัย" />
            </Field>

            <Field label="หมายเหตุเพิ่มเติม">
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-red-500 focus:outline-none resize-none"
                placeholder="รายละเอียดเพิ่มเติม ลักษณะเฉพาะ หมายเลขหมาย ฯลฯ" />
            </Field>

            <div className="flex gap-2 pt-2">
              <button onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800">
                ยกเลิก
              </button>
              <button onClick={handleSubmit} disabled={loading}
                className="flex-1 py-2.5 rounded-lg bg-gradient-to-r from-red-600 to-orange-600 text-white font-bold hover:-translate-y-0.5 transition disabled:opacity-50">
                {loading ? "กำลังบันทึก..." : editing ? "บันทึกการแก้ไข" : "เพิ่มเข้า Watchlist"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-bold tracking-wider uppercase text-slate-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}