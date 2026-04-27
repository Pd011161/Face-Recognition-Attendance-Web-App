'use client'

import React, { useRef, useState, useEffect, ChangeEvent, useCallback } from "react";

const API = "http://localhost:8000";

type Detection = {
  name: string; is_known: boolean; is_dangerous: boolean;
  danger_level: "low" | "medium" | "high" | "critical" | null;
  reason: string; notes: string; score: number | null;
  face_thumb_b64: string; box: [number, number, number, number];
};
type NewAlert = {
  id: number; person_name: string; danger_level: string;
  reason: string; time: string; date: string;
};
type AlertLogItem = {
  id: number; personName: string; dangerLevel: string; reason: string;
  time: string; date: string; faceThumb: string; frameImage: string;
  placeName: string; lat: number; lng: number; score: number | null; count: number;
};
type PipelineConfig = {
  detector: string; encoder: string; tolerance: number; tolerance_default: number;
  retinaface_available: boolean; dlib_available: boolean;
  last_detect_ms: number; last_encode_ms: number; last_total_ms: number;
};

type SourceMode = "webcam" | "file";

const LEVEL_STYLES: Record<string, { badge: string; border: string; text: string; glow: string }> = {
  critical: { badge: "bg-red-600 text-white", border: "border-red-500", text: "text-red-500", glow: "shadow-[0_0_20px_rgba(239,68,68,0.5)]" },
  high:     { badge: "bg-orange-600 text-white", border: "border-orange-500", text: "text-orange-500", glow: "shadow-[0_0_15px_rgba(249,115,22,0.4)]" },
  medium:   { badge: "bg-amber-500 text-white", border: "border-amber-500", text: "text-amber-500", glow: "" },
  low:      { badge: "bg-emerald-600 text-white", border: "border-emerald-500", text: "text-emerald-500", glow: "" },
};
const LEVEL_TH: Record<string, string> = { critical: "วิกฤต", high: "สูง", medium: "กลาง", low: "ต่ำ" };
const lv = (l: string | null) => (l && LEVEL_STYLES[l]) || LEVEL_STYLES.medium;

export default function LiveDetectPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const intervalIdRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isDetectingRef = useRef(false);
  const placeNameRef = useRef("");
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastAlertAtRef = useRef<Record<string, number>>({});

  const [source, setSource] = useState<SourceMode>("webcam");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [intervalMs, setIntervalMs] = useState(1000);
  const [frameCount, setFrameCount] = useState(0);
  const [liveDetections, setLiveDetections] = useState<Detection[]>([]);
  const [alertLog, setAlertLog] = useState<AlertLogItem[]>([]);
  const [saveToDb, setSaveToDb] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [continuousAlert, setContinuousAlert] = useState(true);
  const [alertCooldownMs, setAlertCooldownMs] = useState(1000);
  const [location, setLocation] = useState({ lat: 0, lng: 0 });
  const [placeName, setPlaceName] = useState("");
  const [toast, setToast] = useState<{ names: string[]; level: string } | null>(null);
  const [modal, setModal] = useState<AlertLogItem | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [stats, setStats] = useState({ watchlist_count: 0, alert_count: 0, today_count: 0 });

  const [pipeline, setPipeline] = useState<PipelineConfig>({
    detector: "scrfd", encoder: "arcface", tolerance: 0.25, tolerance_default: 0.25,
    retinaface_available: false, dlib_available: false,
    last_detect_ms: 0, last_encode_ms: 0, last_total_ms: 0,
  });
  const [cfgLoading, setCfgLoading] = useState(false);

  // Init
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(async (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&accept-language=th,en`);
          const d = await r.json();
          setPlaceName(d.display_name || ""); placeNameRef.current = d.display_name || "";
        } catch {}
      }, () => {}, { enableHighAccuracy: false, timeout: 8000 });
    }
    refreshStats(); fetchPipelineConfig();
    const t = setInterval(refreshStats, 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { placeNameRef.current = placeName; }, [placeName]);
  useEffect(() => () => stopDetection(), []); // eslint-disable-line

  const refreshStats = async () => {
    try { const r = await fetch(`${API}/stats`); if (r.ok) setStats(await r.json()); } catch {}
  };
  const fetchPipelineConfig = async () => {
    try { const r = await fetch(`${API}/pipeline-config`); if (r.ok) setPipeline(await r.json()); } catch {}
  };
  const switchPipeline = async (updates: Record<string, any>) => {
    setCfgLoading(true);
    try {
      const r = await fetch(`${API}/pipeline-config`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      if (r.ok) { const d = await r.json(); setPipeline(d.config); }
    } catch {} finally { setCfgLoading(false); }
  };

  // Sound
  const playAlertSound = useCallback((level: string) => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      const ctx = audioCtxRef.current;
      const freq = level === "critical" ? 880 : level === "high" ? 660 : 520;
      const beeps = level === "critical" ? 3 : level === "high" ? 2 : 1;
      for (let i = 0; i < beeps; i++) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = "square"; osc.frequency.value = freq;
        osc.connect(gain); gain.connect(ctx.destination);
        const s = ctx.currentTime + i * 0.18;
        gain.gain.setValueAtTime(0, s); gain.gain.linearRampToValueAtTime(0.15, s + 0.01);
        gain.gain.linearRampToValueAtTime(0, s + 0.15); osc.start(s); osc.stop(s + 0.16);
      }
    } catch {}
  }, [soundEnabled]);

  // Source
  const switchSource = (m: SourceMode) => { if (m === source) return; stopDetection(); setSource(m); setVideoFile(null); setFrameCount(0); if (videoRef.current) { videoRef.current.srcObject = null; videoRef.current.src = ""; } };
  const onFileSelected = (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (!f) return; setVideoFile(f); if (videoRef.current) { videoRef.current.srcObject = null; videoRef.current.src = URL.createObjectURL(f); videoRef.current.loop = true; } };

  // Start / Stop
  const startDetection = async () => {
    setErrorMsg("");
    if (source === "webcam") {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
        setStream(s); if (videoRef.current) { videoRef.current.srcObject = s; await videoRef.current.play(); }
      } catch (e: any) { setErrorMsg("ไม่สามารถเปิดกล้อง: " + (e?.message || e)); return; }
    } else {
      if (!videoFile) { setErrorMsg("กรุณาเลือกไฟล์วิดีโอก่อน"); return; }
      if (videoRef.current) try { await videoRef.current.play(); } catch {}
    }
    isDetectingRef.current = true; setIsDetecting(true); runLoop();
  };
  const runLoop = () => { if (intervalIdRef.current) clearInterval(intervalIdRef.current); intervalIdRef.current = setInterval(captureAndDetect, intervalMs); };
  useEffect(() => { if (isDetecting) runLoop(); }, [intervalMs]); // eslint-disable-line
  const stopDetection = () => {
    isDetectingRef.current = false; setIsDetecting(false); lastAlertAtRef.current = {};
    if (intervalIdRef.current) { clearInterval(intervalIdRef.current); intervalIdRef.current = null; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); setStream(null); }
    if (videoRef.current && source === "webcam") videoRef.current.srcObject = null;
  };

  // Detect loop
  const captureAndDetect = async () => {
    if (!isDetectingRef.current) return;
    const v = videoRef.current, c = canvasRef.current;
    if (!v || !c || v.readyState < 2) return;
    c.width = v.videoWidth || 640; c.height = v.videoHeight || 360;
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    setFrameCount(n => n + 1);

    c.toBlob(async (blob) => {
      if (!blob) return;
      const fd = new FormData();
      fd.append("file", blob, "frame.jpg");
      fd.append("latitude", String(location.lat)); fd.append("longitude", String(location.lng));
      fd.append("place_name", placeNameRef.current); fd.append("save_to_db", String(saveToDb));
      try {
        const res = await fetch(`${API}/detect`, { method: "POST", body: fd });
        if (!res.ok) return;
        const data = await res.json();
        setLiveDetections(data.detections || []);
        // Update timing from response
        if (data.timing) setPipeline(p => ({ ...p, last_detect_ms: data.timing.detect_ms, last_encode_ms: data.timing.encode_ms, last_total_ms: data.timing.total_ms }));
        if (data.pipeline) setPipeline(p => ({ ...p, detector: data.pipeline.detector, encoder: data.pipeline.encoder, tolerance: data.pipeline.tolerance }));
        // Continuous alert
        if (continuousAlert) {
          const dang = (data.detections || []).filter((d: Detection) => d.is_dangerous);
          if (dang.length > 0) handleContinuousAlert(dang, data.frame_b64);
        }
        // DB alerts → log
        if (data.new_alerts?.length > 0) mergeAlertsToLog(data.new_alerts, data.frame_b64, data.detections || []);
      } catch {}
    }, "image/jpeg", 0.85);
  };

  const handleContinuousAlert = (dangerous: Detection[], frameB64: string) => {
    const now = Date.now();
    const order: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };
    const fresh: Detection[] = []; let topLevel = "medium";
    for (const d of dangerous) {
      const last = lastAlertAtRef.current[d.name] || 0;
      if (now - last >= alertCooldownMs) {
        lastAlertAtRef.current[d.name] = now; fresh.push(d);
        if ((order[d.danger_level || ""] || 0) > (order[topLevel] || 0)) topLevel = d.danger_level || "medium";
      }
    }
    if (fresh.length > 0) { playAlertSound(topLevel); setToast({ names: fresh.map(d => d.name), level: topLevel }); setTimeout(() => setToast(null), 2500); }
  };

  const mergeAlertsToLog = (alerts: NewAlert[], frameB64: string, dets: Detection[]) => {
    setAlertLog(prev => {
      const next = [...prev];
      for (const a of alerts) {
        const det = dets.find(d => d.name === a.person_name);
        const item: AlertLogItem = { id: a.id, personName: a.person_name, dangerLevel: a.danger_level, reason: a.reason, time: a.time, date: a.date, faceThumb: det?.face_thumb_b64 || "", frameImage: frameB64, placeName: placeNameRef.current, lat: location.lat, lng: location.lng, score: det?.score ?? null, count: 1 };
        const idx = next.findIndex(x => x.personName === a.person_name);
        if (idx >= 0) { item.count = next[idx].count + 1; next.splice(idx, 1); }
        next.unshift(item);
      }
      return next.slice(0, 200);
    });
    refreshStats();
  };

  const liveDangerous = liveDetections.filter(d => d.is_dangerous);
  const liveUnknown = liveDetections.filter(d => !d.is_dangerous);
  const isArcface = pipeline.encoder === "arcface";

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 pb-10">
      <div className="fixed inset-0 pointer-events-none opacity-[0.025]"
        style={{ backgroundImage: "linear-gradient(rgba(239,68,68,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(239,68,68,0.5) 1px, transparent 1px)", backgroundSize: "40px 40px" }} />

      {/* Toast */}
      {toast && (
        <div className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-6 py-3.5 rounded-xl border-2 ${lv(toast.level).border} bg-slate-900/95 backdrop-blur shadow-2xl ${lv(toast.level).glow} animate-pulse`}>
          <div className="flex items-center gap-3">
            <span className="text-2xl">🚨</span>
            <div>
              <div className={`font-black ${lv(toast.level).text}`}>ตรวจพบบุคคลเฝ้าระวัง!</div>
              <div className="text-sm text-slate-300">{toast.names.join(", ")} · ระดับ {LEVEL_TH[toast.level] || toast.level}</div>
            </div>
          </div>
        </div>
      )}

      <div className="relative max-w-[1600px] mx-auto px-4 pt-4">

        {/* ── Compact toolbar (replaces duplicate header) ── */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="flex gap-1.5 mr-auto">
            <StatChip label="Watchlist" value={stats.watchlist_count} />
            <StatChip label="วันนี้" value={stats.today_count} color="text-amber-400" />
            <StatChip label="รวม" value={stats.alert_count} color="text-red-400" />
          </div>
          <div className="flex bg-slate-800/80 border border-slate-700 rounded-lg p-0.5 gap-0.5">
            <button onClick={() => switchSource("webcam")}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition ${source === "webcam" ? "bg-red-600 text-white" : "text-slate-400 hover:text-white"}`}>
              📸 Webcam
            </button>
            <button onClick={() => switchSource("file")}
              className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition ${source === "file" ? "bg-red-600 text-white" : "text-slate-400 hover:text-white"}`}>
              🎬 วิดีโอ
            </button>
          </div>
        </div>

        {errorMsg && <div className="mb-3 bg-red-900/40 border border-red-600 text-red-200 rounded-lg px-3 py-2 text-sm">⚠️ {errorMsg}</div>}

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-4 items-start">

          {/* ═══ LEFT ═══ */}
          <div className="space-y-3">
            {/* Video */}
            <div className="relative bg-black rounded-2xl overflow-hidden border border-slate-800 shadow-2xl aspect-video">
              <video ref={videoRef} className="absolute inset-0 w-full h-full object-contain bg-black" autoPlay muted playsInline />
              {isDetecting && (<>
                <div className="absolute inset-0 pointer-events-none z-10">
                  <div className="absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_14px_rgba(239,68,68,0.9)]" style={{ animation: "scanMove 2.5s linear infinite" }} />
                </div>
                <div className="absolute inset-3 pointer-events-none z-10">
                  <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-red-500/70" />
                  <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-red-500/70" />
                  <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-red-500/70" />
                  <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-red-500/70" />
                </div>
                <div className="absolute top-3 left-3 z-20 flex items-center gap-1.5 bg-red-600/90 backdrop-blur rounded-full px-2.5 py-1 shadow-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                  <span className="text-[10px] text-white font-black tracking-widest">LIVE</span>
                </div>
                <div className="absolute top-3 right-3 z-20 bg-black/60 backdrop-blur rounded px-2 py-0.5 border border-slate-700">
                  <span className="text-[10px] text-emerald-400 font-mono">F:{frameCount}</span>
                </div>
                {liveDetections.length > 0 && (
                  <div className="absolute bottom-3 left-3 z-20 flex gap-1.5">
                    {liveDangerous.length > 0 && <div className="bg-red-600/90 backdrop-blur rounded-md px-2.5 py-1 shadow-lg text-[10px] text-white font-bold">⚠️ {liveDangerous.length} เฝ้าระวัง</div>}
                    {liveUnknown.length > 0 && <div className="bg-slate-700/90 backdrop-blur rounded-md px-2.5 py-1 text-[10px] text-slate-200 font-bold">{liveUnknown.length} Unknown</div>}
                  </div>
                )}
              </>)}
              {source === "webcam" && !stream && !isDetecting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 z-20">
                  <div className="text-5xl mb-2 opacity-40">📸</div>
                  <p className="text-xs">กดปุ่ม START เพื่อเปิดกล้อง</p>
                </div>
              )}
              {source === "file" && !videoFile && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 z-20 cursor-pointer hover:bg-white/5 transition" onClick={() => fileInputRef.current?.click()}>
                  <div className="text-5xl mb-2 opacity-50">🎬</div>
                  <p className="text-xs">คลิกเพื่อเลือกไฟล์วิดีโอ</p>
                  <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={onFileSelected} />
                </div>
              )}
            </div>
            {source === "file" && videoFile && (
              <button onClick={() => fileInputRef.current?.click()} className="text-[11px] text-slate-400 hover:text-slate-200 underline">
                เปลี่ยนไฟล์ ({videoFile.name})
                <input ref={fileInputRef} type="file" accept="video/*" className="hidden" onChange={onFileSelected} />
              </button>
            )}

            {/* Controls */}
            <div className="flex gap-2">
              <button onClick={startDetection} disabled={isDetecting}
                className={`flex-1 py-3 rounded-xl font-black tracking-widest text-sm transition ${isDetecting ? "bg-slate-700 text-slate-500 cursor-not-allowed" : "bg-gradient-to-r from-red-600 to-orange-600 text-white hover:shadow-red-500/30 hover:-translate-y-0.5 shadow-lg"}`}>
                ▶ START
              </button>
              <button onClick={stopDetection} disabled={!isDetecting}
                className={`flex-1 py-3 rounded-xl font-black tracking-widest text-sm transition ${!isDetecting ? "bg-slate-800 text-slate-600 cursor-not-allowed border border-slate-700" : "bg-slate-800 text-red-400 border border-red-600 hover:bg-red-950"}`}>
                ⏹ STOP
              </button>
            </div>

            {/* Live strip */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">เฟรมปัจจุบัน</span>
                <span className="bg-slate-800 border border-slate-700 rounded-full px-1.5 text-[10px] font-mono text-slate-300">{liveDetections.length}</span>
              </div>
              {liveDetections.length === 0 ? (
                <p className="text-[11px] text-slate-600 text-center py-3">ไม่มีใบหน้าในเฟรม</p>
              ) : (
                <div className="flex gap-1.5 overflow-x-auto pb-1">
                  {liveDetections.map((d, i) => {
                    const st = lv(d.danger_level);
                    return (
                      <div key={i} className={`flex-shrink-0 w-24 rounded-lg overflow-hidden border-2 ${d.is_dangerous ? st.border : "border-slate-700"} ${d.is_dangerous ? st.glow : ""}`}>
                        <img src={d.face_thumb_b64 ? `data:image/jpeg;base64,${d.face_thumb_b64}` : ""} alt="" className="w-full h-20 object-cover bg-slate-800" />
                        <div className="px-1.5 py-1 bg-slate-900">
                          <div className={`text-[10px] font-bold truncate ${d.is_dangerous ? st.text : "text-slate-400"}`}>
                            {d.is_dangerous ? d.name : "Unknown"}
                          </div>
                          {d.is_dangerous && d.danger_level && <div className={`inline-block mt-0.5 text-[8px] font-bold px-1 py-0.5 rounded ${st.badge}`}>{LEVEL_TH[d.danger_level]}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── Pipeline Config Panel ── */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black tracking-widest text-slate-500 uppercase">🧠 Pipeline</span>
                {cfgLoading && <div className="w-3 h-3 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-slate-500 font-bold block mb-1">DETECTOR</label>
                  <div className="flex gap-0.5 bg-slate-800 border border-slate-700 rounded-lg p-0.5">
                    <PillBtn active={pipeline.detector === "scrfd"} onClick={() => switchPipeline({ detector: "scrfd" })} disabled={cfgLoading}>SCRFD</PillBtn>
                    <PillBtn active={pipeline.detector === "retinaface"} onClick={() => switchPipeline({ detector: "retinaface" })} disabled={cfgLoading} warn={!pipeline.retinaface_available}>RetinaFace</PillBtn>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-slate-500 font-bold block mb-1">ENCODER</label>
                  <div className="flex gap-0.5 bg-slate-800 border border-slate-700 rounded-lg p-0.5">
                    <PillBtn active={pipeline.encoder === "arcface"} onClick={() => switchPipeline({ encoder: "arcface" })} disabled={cfgLoading}>ArcFace</PillBtn>
                    <PillBtn active={pipeline.encoder === "dlib"} onClick={() => switchPipeline({ encoder: "dlib" })} disabled={cfgLoading} warn={!pipeline.dlib_available}>dlib</PillBtn>
                  </div>
                </div>
              </div>

              {/* Tolerance slider */}
              <div className="flex items-center gap-2">
                <label className="text-[10px] text-slate-500 font-bold whitespace-nowrap min-w-[70px]">
                  {isArcface ? "SIMILARITY ≥" : "DISTANCE <"}
                </label>
                <input type="range"
                  min={isArcface ? 0.10 : 0.25} max={isArcface ? 0.60 : 0.70} step={0.01}
                  value={pipeline.tolerance}
                  onChange={e => { const v = parseFloat(e.target.value); setPipeline(p => ({ ...p, tolerance: v })); }}
                  onMouseUp={() => switchPipeline({ tolerance: pipeline.tolerance })}
                  onTouchEnd={() => switchPipeline({ tolerance: pipeline.tolerance })}
                  className="flex-1 accent-red-600 h-1.5" />
                <span className="font-mono text-red-400 text-xs w-10 text-right">{pipeline.tolerance.toFixed(2)}</span>
                <button onClick={() => switchPipeline({ tolerance: pipeline.tolerance_default })}
                  className="text-[9px] text-slate-500 border border-slate-700 rounded px-1.5 py-0.5 hover:text-slate-300 hover:border-slate-500"
                  title={`Default: ${pipeline.tolerance_default}`}>
                  RST
                </button>
              </div>
              <div className="text-[9px] text-slate-600 text-center">
                {isArcface ? "↑ เข้มงวดขึ้น (ต้อง similar มากขึ้น)" : "↓ เข้มงวดขึ้น (ต้อง distance น้อยลง)"}
              </div>

              {/* Benchmark */}
              {pipeline.last_total_ms > 0 && (
                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <TimingBox label={pipeline.detector.toUpperCase()} ms={pipeline.last_detect_ms} color="text-emerald-400" />
                  <TimingBox label={pipeline.encoder === "arcface" ? "ArcFace" : "dlib"} ms={pipeline.last_encode_ms} color="text-blue-400" />
                  <TimingBox label="TOTAL" ms={pipeline.last_total_ms} color="text-amber-400" />
                </div>
              )}
            </div>

            {/* ── Settings ── */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 space-y-2.5 text-sm">
              <div className="flex items-center gap-3">
                <label className="text-slate-400 text-xs whitespace-nowrap min-w-[90px]">ความถี่:</label>
                <input type="range" min={500} max={5000} step={250} value={intervalMs} onChange={e => setIntervalMs(parseInt(e.target.value))} className="flex-1 accent-red-600 h-1.5" />
                <span className="font-mono text-red-400 text-xs w-10 text-right">{(intervalMs / 1000).toFixed(1)}s</span>
              </div>
              <Toggle label="บันทึกลง DB" checked={saveToDb} onChange={setSaveToDb} hint="กันซ้ำ 30 วิ/คน" />
              <Toggle label="🔊 เสียงเตือน" checked={soundEnabled} onChange={setSoundEnabled} />
              <Toggle label="🔁 เตือนต่อเนื่อง" checked={continuousAlert} onChange={setContinuousAlert} />
              {continuousAlert && (
                <div className="flex items-center gap-2 pl-[90px]">
                  <span className="text-[10px] text-slate-500">Cooldown:</span>
                  <input type="range" min={500} max={10000} step={500} value={alertCooldownMs} onChange={e => setAlertCooldownMs(parseInt(e.target.value))} className="flex-1 accent-red-600 h-1.5" />
                  <span className="font-mono text-red-400 text-[10px] w-10 text-right">{(alertCooldownMs / 1000).toFixed(1)}s</span>
                </div>
              )}
              {placeName && (
                <div className="flex items-start gap-2 pt-1.5 border-t border-slate-800">
                  <span className="text-slate-500 text-xs whitespace-nowrap min-w-[90px]">📍 Location:</span>
                  <span className="text-[10px] text-slate-400 break-words">{placeName}</span>
                </div>
              )}
            </div>
          </div>

          {/* ═══ RIGHT: Alert Feed ═══ */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm flex items-center gap-1.5">
                <span className="text-red-500">🚨</span> Alert Feed
                <span className="bg-red-600/20 border border-red-600/40 rounded-full px-2 py-0.5 text-[10px] text-red-400 font-mono">{alertLog.length}</span>
              </h2>
              <button onClick={() => setAlertLog([])} className="text-[10px] text-slate-400 border border-slate-700 rounded px-2 py-0.5 hover:text-red-400 hover:border-red-600 transition">Clear</button>
            </div>
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl max-h-[720px] overflow-y-auto">
              {alertLog.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-slate-600">
                  <span className="text-3xl opacity-40 mb-1.5">🛡️</span>
                  <span className="text-xs">ยังไม่มีการแจ้งเตือน</span>
                  <span className="text-[10px] mt-0.5 text-slate-700">ระบบกำลังเฝ้าระวัง...</span>
                </div>
              ) : alertLog.map(item => {
                const st = lv(item.dangerLevel);
                return (
                  <div key={`${item.personName}-${item.id}`} onClick={() => setModal(item)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 border-b last:border-b-0 border-slate-800 hover:bg-slate-800/50 cursor-pointer transition border-l-4 ${st.border}`}>
                    <img src={item.faceThumb ? `data:image/jpeg;base64,${item.faceThumb}` : ""} alt="" className="w-12 h-12 rounded-lg object-cover bg-slate-800 border border-slate-700 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-bold text-xs ${st.text}`}>{item.personName}</span>
                        <span className={`text-[8px] font-bold px-1 py-0.5 rounded ${st.badge}`}>{LEVEL_TH[item.dangerLevel]}</span>
                      </div>
                      {item.reason && <div className="text-[10px] text-slate-400 truncate">{item.reason}</div>}
                      <div className="text-[10px] text-slate-500 truncate">📍 {item.placeName || "—"}</div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                      <span className="text-[10px] font-mono text-slate-400">{item.time}</span>
                      {item.count > 1 && <span className="bg-slate-800 border border-slate-700 rounded-full px-1.5 py-0.5 text-[9px] font-mono text-slate-300">×{item.count}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <canvas ref={canvasRef} style={{ display: "none" }} />

      {/* Modal */}
      {modal && (
        <div onClick={() => setModal(null)} className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div onClick={e => e.stopPropagation()}
            className={`bg-slate-900 rounded-2xl overflow-hidden max-w-3xl w-full shadow-2xl relative border-2 ${lv(modal.dangerLevel).border} my-8 max-h-[90vh] overflow-y-auto`}>
            <button onClick={() => setModal(null)} className="sticky top-3 ml-auto mr-3 z-10 w-8 h-8 rounded-full bg-black/70 text-white grid place-items-center hover:bg-black float-right">✕</button>
            <img src={modal.frameImage ? `data:image/jpeg;base64,${modal.frameImage}` : ""} alt="" className="w-full max-h-[50vh] object-contain bg-black" />
            <div className="p-5 space-y-3 clear-both">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="text-xl font-black text-white">{modal.personName}</span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded ${lv(modal.dangerLevel).badge}`}>ระดับ{LEVEL_TH[modal.dangerLevel]}</span>
                {modal.count > 1 && <span className="bg-slate-800 border border-slate-700 rounded-full px-2 py-0.5 text-xs font-mono text-slate-300">×{modal.count}</span>}
                {modal.score !== null && <span className="bg-slate-800 rounded-full px-2 py-0.5 text-xs font-mono text-slate-400">score: {modal.score.toFixed(2)}</span>}
              </div>
              {modal.reason && (
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold tracking-wider uppercase mb-1">เหตุผล</div>
                  <div className="text-sm text-slate-200">{modal.reason}</div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">เวลาที่พบ</div>
                  <div className="mt-1 text-slate-200 font-mono text-xs">🕒 {modal.date} {modal.time}</div>
                </div>
                <div className="bg-slate-800/60 rounded-lg p-3 border border-slate-700">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">สถานที่</div>
                  <div className="mt-1 text-slate-200 text-xs break-words">📍 {modal.placeName || "—"}</div>
                </div>
              </div>
              {modal.lat !== 0 && modal.lng !== 0 && (
                <a href={`https://maps.google.com/maps?q=${modal.lat},${modal.lng}`} target="_blank" rel="noreferrer"
                  className="inline-block text-xs text-red-400 hover:text-red-300 underline">เปิดใน Google Maps →</a>
              )}
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @keyframes scanMove { 0% { top: 0%; opacity: 0; } 5% { opacity: 1; } 95% { opacity: 1; } 100% { top: 100%; opacity: 0; } }
      `}</style>
    </div>
  );
}

// ── Components ──
function StatChip({ label, value, color = "text-slate-200" }: { label: string; value: number; color?: string }) {
  return (
    <div className="bg-slate-900/80 border border-slate-700 rounded-md px-2.5 py-1 flex items-center gap-1.5">
      <span className="text-[10px] text-slate-500">{label}</span>
      <span className={`font-black font-mono text-sm ${color}`}>{value}</span>
    </div>
  );
}
function PillBtn({ children, active, onClick, disabled, warn }: { children: React.ReactNode; active: boolean; onClick: () => void; disabled?: boolean; warn?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className={`flex-1 py-1.5 rounded-md text-[10px] font-bold transition ${active ? "bg-red-600 text-white" : "text-slate-400 hover:text-white"} ${disabled ? "opacity-50" : ""}`}>
      {children}{warn && <span className="ml-0.5 text-[8px] text-yellow-400">⚠</span>}
    </button>
  );
}
function TimingBox({ label, ms, color }: { label: string; ms: number; color: string }) {
  return (
    <div className="bg-slate-800/60 border border-slate-700 rounded-lg p-1.5">
      <div className="text-[9px] text-slate-500 font-bold">{label}</div>
      <div className={`text-sm font-mono font-bold ${color}`}>{ms}<span className="text-[9px] text-slate-500 ml-0.5">ms</span></div>
    </div>
  );
}
function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div className="flex items-center gap-3">
      <label className="text-slate-400 text-xs whitespace-nowrap min-w-[90px]">{label}</label>
      <label className="inline-flex items-center cursor-pointer">
        <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="sr-only peer" />
        <div className="relative w-9 h-5 bg-slate-700 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-red-600" />
      </label>
      {hint && <span className="text-[10px] text-slate-600">({hint})</span>}
    </div>
  );
}