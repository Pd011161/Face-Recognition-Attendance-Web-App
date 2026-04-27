'use client';

import React, { useEffect, useState } from "react";

const API = "http://localhost:8000";

type Alert = {
  id: number;
  person_name: string;
  danger_level: string;
  reason: string;
  date: string;
  time: string;
  latitude: number;
  longitude: number;
  place_name: string;
  face_thumb_b64: string;
  frame_b64: string;
  score: number | null;
};

const LEVELS = ["critical", "high", "medium", "low"];

const LEVEL_STYLES: Record<string, { badge: string; border: string; text: string; bar: string }> = {
  critical: { badge: "bg-red-600 text-white", border: "border-red-500", text: "text-red-400", bar: "bg-red-600" },
  high:     { badge: "bg-orange-600 text-white", border: "border-orange-500", text: "text-orange-400", bar: "bg-orange-600" },
  medium:   { badge: "bg-amber-500 text-white", border: "border-amber-500", text: "text-amber-400", bar: "bg-amber-500" },
  low:      { badge: "bg-emerald-600 text-white", border: "border-emerald-500", text: "text-emerald-400", bar: "bg-emerald-600" },
};

const LEVEL_LABEL_TH: Record<string, string> = {
  critical: "วิกฤต", high: "สูง", medium: "ปานกลาง", low: "ต่ำ",
};

const PAGE_SIZE = 12;

export default function AlertLogPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<string>("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(0);
  const [modal, setModal] = useState<Alert | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Alert | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  const showToast = (type: "ok" | "err", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 2500);
  };

  const fetchAlerts = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (levelFilter) params.set("level", levelFilter);
      if (search) params.set("name", search);
      if (dateFrom) params.set("date_from", dateFrom);
      if (dateTo) params.set("date_to", dateTo);
      const r = await fetch(`${API}/alerts?${params}`);
      const d = await r.json();
      setAlerts(d.alerts || []);
      setPage(0);
    } catch {
      showToast("err", "ไม่สามารถเชื่อมต่อ server");
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchAlerts(); }, []); // eslint-disable-line
  useEffect(() => { const t = setTimeout(fetchAlerts, 400); return () => clearTimeout(t); }, [search, levelFilter, dateFrom, dateTo]); // eslint-disable-line

  const deleteOne = async (id: number) => {
    const r = await fetch(`${API}/alerts/${id}`, { method: "DELETE" });
    if (r.ok) { showToast("ok", "ลบแล้ว"); fetchAlerts(); }
    else showToast("err", "ลบไม่สำเร็จ");
    setConfirmDel(null);
  };

  const clearAll = async () => {
    const r = await fetch(`${API}/alerts/clear`, { method: "POST" });
    if (r.ok) { showToast("ok", "ล้างทั้งหมด"); fetchAlerts(); }
    setConfirmClear(false);
  };

  const pageCount = Math.max(1, Math.ceil(alerts.length / PAGE_SIZE));
  const paged = alerts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  // Quick counts
  const byLevel = alerts.reduce((acc: Record<string, number>, a) => {
    acc[a.danger_level] = (acc[a.danger_level] || 0) + 1;
    return acc;
  }, {});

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
        <header className="flex flex-wrap items-center justify-between gap-4 mb-5">
          <div>
            <h1 className="text-2xl font-black tracking-wider flex items-center gap-2">
              🚨 <span>ALERT <span className="text-red-500">LOG</span></span>
            </h1>
            <p className="text-xs text-slate-400 mt-1">ประวัติการตรวจจับบุคคลเฝ้าระวังทั้งหมด</p>
          </div>
          <div className="flex gap-2">
            <button onClick={fetchAlerts}
              className="px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-sm font-bold hover:border-red-500">
              ↻ รีเฟรช
            </button>
            <button onClick={() => setConfirmClear(true)}
              className="px-4 py-2 rounded-lg border border-red-600 text-red-400 text-sm font-bold hover:bg-red-950">
              🗑 ล้างทั้งหมด
            </button>
          </div>
        </header>

        {/* Summary */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
          <SummaryCard label="รวมทั้งหมด" value={alerts.length} color="text-slate-200" />
          {LEVELS.map((lv) => (
            <SummaryCard key={lv} label={LEVEL_LABEL_TH[lv]} value={byLevel[lv] || 0}
              color={LEVEL_STYLES[lv].text} accent={LEVEL_STYLES[lv].bar} />
          ))}
        </div>

        {/* Filters */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 mb-5 flex flex-wrap gap-3">
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 ค้นหาชื่อ..."
            className="flex-1 min-w-[200px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm focus:border-red-500 focus:outline-none" />
          <div className="flex gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1">
            <FilterBtn active={levelFilter === ""} onClick={() => setLevelFilter("")}>ทุกระดับ</FilterBtn>
            {LEVELS.map((lv) => (
              <FilterBtn key={lv} active={levelFilter === lv} onClick={() => setLevelFilter(lv)}
                activeClass={LEVEL_STYLES[lv].bar}>
                {LEVEL_LABEL_TH[lv]}
              </FilterBtn>
            ))}
          </div>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-red-500 focus:outline-none" />
          <span className="self-center text-slate-500 text-sm">→</span>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-200 focus:border-red-500 focus:outline-none" />
          {(search || levelFilter || dateFrom || dateTo) && (
            <button onClick={() => { setSearch(""); setLevelFilter(""); setDateFrom(""); setDateTo(""); }}
              className="px-3 py-2 text-sm text-slate-400 hover:text-red-400">
              ล้างตัวกรอง
            </button>
          )}
        </div>

        {/* Alerts grid */}
        {loading && alerts.length === 0 ? (
          <div className="text-center py-20 text-slate-500">กำลังโหลด...</div>
        ) : paged.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl py-20 text-center text-slate-500">
            <div className="text-5xl mb-3 opacity-40">🛡️</div>
            <p className="text-sm">ไม่พบการแจ้งเตือน</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {paged.map((a) => {
                const st = LEVEL_STYLES[a.danger_level] || LEVEL_STYLES.medium;
                return (
                  <div key={a.id} className={`bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden hover:-translate-y-0.5 transition border-l-4 ${st.border} cursor-pointer`}
                    onClick={() => setModal(a)}>
                    <div className="relative aspect-video bg-slate-800">
                      {a.face_thumb_b64 ? (
                        <img src={`data:image/jpeg;base64,${a.face_thumb_b64}`} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full grid place-items-center text-3xl text-slate-700">👤</div>
                      )}
                      <div className={`absolute top-2 left-2 text-[10px] font-black px-2 py-1 rounded ${st.badge}`}>
                        {LEVEL_LABEL_TH[a.danger_level] || a.danger_level}
                      </div>
                      <div className="absolute top-2 right-2 bg-black/70 backdrop-blur border border-slate-700 rounded-md px-2 py-0.5 text-[10px] font-mono text-slate-300">
                        #{a.id}
                      </div>
                    </div>
                    <div className="p-3 space-y-1.5">
                      <div className={`font-bold truncate ${st.text}`}>{a.person_name}</div>
                      {a.reason && <div className="text-xs text-slate-400 line-clamp-1">{a.reason}</div>}
                      <div className="text-[11px] text-slate-500 font-mono">🕒 {a.date} {a.time}</div>
                      <div className="text-[11px] text-slate-500 truncate">📍 {a.place_name || "—"}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {pageCount > 1 && (
              <div className="flex justify-center items-center gap-2 mt-6">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 disabled:opacity-40">
                  ← ก่อนหน้า
                </button>
                <span className="text-slate-400 text-sm px-3">
                  หน้า <span className="font-bold text-slate-200">{page + 1}</span> / {pageCount}
                </span>
                <button onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={page + 1 >= pageCount}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 disabled:opacity-40">
                  ถัดไป →
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Detail modal */}
      {modal && (
        <div onClick={() => setModal(null)} className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-start justify-center p-4 overflow-y-auto">
          <div onClick={(e) => e.stopPropagation()}
            className={`bg-slate-900 rounded-2xl overflow-hidden max-w-4xl w-full my-8 shadow-2xl relative border-2 max-h-[90vh] overflow-y-auto ${(LEVEL_STYLES[modal.danger_level] || LEVEL_STYLES.medium).border}`}>
            <button onClick={() => setModal(null)}
              className="sticky top-3 ml-auto mr-3 z-10 w-9 h-9 rounded-full bg-black/70 text-white grid place-items-center hover:bg-black float-right">✕</button>
            <img src={modal.frame_b64 ? `data:image/jpeg;base64,${modal.frame_b64}` : ""}
              alt={modal.person_name} className="w-full max-h-[50vh] object-contain bg-black" />
            <div className="p-5 space-y-3 clear-both">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-2xl font-black text-white">{modal.person_name}</span>
                <span className={`text-xs font-bold px-2.5 py-1 rounded ${(LEVEL_STYLES[modal.danger_level] || LEVEL_STYLES.medium).badge}`}>
                  ระดับ{LEVEL_LABEL_TH[modal.danger_level] || modal.danger_level}
                </span>
                <span className="bg-slate-800 border border-slate-700 rounded-full px-2 py-0.5 text-xs font-mono text-slate-400">
                  Alert #{modal.id}
                </span>
                {modal.score !== null && (
                  <span className="bg-slate-800 rounded-full px-2 py-0.5 text-xs font-mono text-slate-400">
                    score: {modal.score.toFixed(2)}
                  </span>
                )}
              </div>
              {modal.reason && (
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[11px] text-slate-500 font-bold tracking-wider uppercase mb-1">เหตุผล</div>
                  <div className="text-sm text-slate-200">{modal.reason}</div>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[11px] text-slate-500 font-bold tracking-wider uppercase mb-1">เวลาที่พบ</div>
                  <div className="text-sm text-slate-200 font-mono">🕒 {modal.date} {modal.time}</div>
                </div>
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[11px] text-slate-500 font-bold tracking-wider uppercase mb-1">สถานที่</div>
                  <div className="text-sm text-slate-200 break-words">📍 {modal.place_name || "—"}</div>
                </div>
              </div>
              {modal.latitude !== 0 && modal.longitude !== 0 && (
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[11px] text-slate-500 font-bold tracking-wider uppercase mb-2">แผนที่</div>
                  <a href={`https://maps.google.com/maps?q=${modal.latitude},${modal.longitude}`} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 text-sm text-red-400 hover:text-red-300">
                    <span className="text-lg">📍</span>
                    <span className="underline">เปิดตำแหน่งใน Google Maps →</span>
                    <span className="text-xs text-slate-500 ml-auto font-mono">{modal.latitude.toFixed(4)}, {modal.longitude.toFixed(4)}</span>
                  </a>
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <button onClick={() => { setConfirmDel(modal); setModal(null); }}
                  className="flex-1 py-2 rounded-lg border border-red-600 text-red-400 font-bold hover:bg-red-950">
                  🗑 ลบบันทึกนี้
                </button>
                <button onClick={() => setModal(null)}
                  className="flex-1 py-2 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 font-bold">
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm clear */}
      {confirmClear && (
        <ConfirmDialog title="ยืนยันการล้างข้อมูลทั้งหมด"
          msg="การดำเนินการนี้จะลบบันทึก Alert ทั้งหมดและไม่สามารถกู้คืนได้"
          onCancel={() => setConfirmClear(false)} onConfirm={clearAll} />
      )}
      {confirmDel && (
        <ConfirmDialog title="ยืนยันการลบ"
          msg={`ลบ Alert #${confirmDel.id} (${confirmDel.person_name}) ใช่หรือไม่?`}
          onCancel={() => setConfirmDel(null)} onConfirm={() => deleteOne(confirmDel.id)} />
      )}
    </div>
  );
}

function SummaryCard({ label, value, color, accent }: { label: string; value: number; color: string; accent?: string }) {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-3 relative overflow-hidden">
      {accent && <div className={`absolute left-0 top-0 bottom-0 w-1 ${accent}`} />}
      <div className="text-[11px] text-slate-500 font-bold tracking-wider uppercase">{label}</div>
      <div className={`text-2xl font-black font-mono mt-1 ${color}`}>{value}</div>
    </div>
  );
}

function FilterBtn({ children, active, onClick, activeClass }: { children: React.ReactNode; active: boolean; onClick: () => void; activeClass?: string }) {
  return (
    <button onClick={onClick}
      className={`px-3 py-1.5 rounded text-xs font-bold transition ${active ? (activeClass || "bg-red-600") + " text-white" : "text-slate-400 hover:text-slate-200"}`}>
      {children}
    </button>
  );
}

function ConfirmDialog({ title, msg, onCancel, onConfirm }: { title: string; msg: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm grid place-items-center p-4" onClick={onCancel}>
      <div className="bg-slate-900 border-2 border-red-500 rounded-2xl p-6 max-w-sm w-full" onClick={(e) => e.stopPropagation()}>
        <div className="text-red-500 text-4xl mb-2">⚠️</div>
        <h3 className="text-lg font-bold mb-2">{title}</h3>
        <p className="text-sm text-slate-400 mb-5">{msg}</p>
        <div className="flex gap-2">
          <button onClick={onCancel} className="flex-1 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800">ยกเลิก</button>
          <button onClick={onConfirm} className="flex-1 py-2 rounded-lg bg-red-600 text-white font-bold hover:bg-red-700">ยืนยัน</button>
        </div>
      </div>
    </div>
  );
}