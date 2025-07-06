'use client'

import React, { useRef, useState, useEffect, ChangeEvent } from "react";

type LogType = {
  name: string,
  date: string,
  time: string,
  status: string,
  latitude: number,
  longitude: number,
  image_base64: string,
  place_name?: string,
};

const ROWS_PER_PAGE = 5;

export default function Page() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [logs, setLogs] = useState<LogType[]>([]);
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState<{ lat: number, lng: number }>({ lat: 0, lng: 0 });
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  // Alert state
  const [alert, setAlert] = useState<{ type: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    if (navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: true }).then(stream => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      });
    }
    fetchLogs();
    const timer = setInterval(fetchLogs, 12000);
    return () => clearInterval(timer);
  }, []);

  // Show alert and auto-hide after 2.5s
  const showAlert = (type: "success" | "error", message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 2500);
  };

  const getPlaceName = async (lat: number, lng: number) => {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&accept-language=en`;
      const resp = await fetch(url);
      if (!resp.ok) return "-";
      const data = await resp.json();
      return data.display_name || "-";
    } catch {
      return "-";
    }
  };

  const checkAttendance = async (status: "IN" | "OUT") => {
    if (!videoRef.current || !canvasRef.current) return;
    setLoading(true);
    const ctx = canvasRef.current.getContext("2d");
    ctx?.drawImage(videoRef.current, 0, 0, 640, 480);

    const placeName = await getPlaceName(location.lat, location.lng);

    canvasRef.current.toBlob(async (blob) => {
      if (!blob) { setLoading(false); return; }
      const formData = new FormData();
      formData.append("file", blob, "frame.jpg");
      formData.append("status", status);
      formData.append("latitude", String(location.lat));
      formData.append("longitude", String(location.lng));
      formData.append("place_name", placeName);

      try {
        const res = await fetch("http://localhost:8000/check", {
          method: "POST",
          body: formData,
        });
        if (res.ok) {
          showAlert("success", status === "IN" ? "Check-in successful!" : "Check-out successful!");
        } else {
          showAlert("error", "Operation failed. Please try again.");
        }
        fetchLogs();
      } catch (e) {
        showAlert("error", "Backend connection failed.");
      }
      setLoading(false);
    }, "image/jpeg");
  };

  const fetchLogs = async () => {
    try {
      const res = await fetch("http://localhost:8000/logs");
      const data = await res.json();
      setLogs(data.logs || []);
    } catch {
      setLogs([]);
    }
  };

  // --- Filter + Pagination ---
  const filteredLogs = logs.filter(l =>
    l.name?.toLowerCase().includes(search.toLowerCase()) ||
    l.place_name?.toLowerCase().includes(search.toLowerCase()) ||
    l.date?.includes(search)
  );
  const pageCount = Math.ceil(filteredLogs.length / ROWS_PER_PAGE);
  const paginatedLogs = filteredLogs.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);

  const handleChangePage = (newPage: number) => {
    setPage(newPage);
  };

  const handleSearch = (e: ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(0);
  };

  return (
    <div className="min-h-screen bg-gradient-to-tr from-indigo-100 via-blue-50 to-white flex flex-col items-center pt-10 font-sans px-2">
      {/* Alert */}
      {alert && (
        <div
          className={`fixed top-6 left-1/2 -translate-x-1/2 z-50 min-w-[300px] px-6 py-3 rounded-xl flex items-center gap-3 shadow-lg
            ${alert.type === "success"
              ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
              : "bg-rose-100 border border-rose-300 text-rose-900"
            }
          `}
        >
          {alert.type === "success" ? (
            <svg className="w-6 h-6 text-emerald-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="w-6 h-6 text-rose-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
          <span className="font-bold">{alert.message}</span>
        </div>
      )}

      <h1 className="text-3xl md:text-4xl font-extrabold mb-7 text-indigo-900 tracking-tight drop-shadow-sm font-inter">
        Face Check-In / Check-Out
      </h1>
      <div className="flex flex-col items-center gap-4 mb-10 w-full">
        <div className="bg-white border border-gray-100 rounded-2xl px-7 py-6 shadow-xl flex flex-col items-center gap-3 w-full max-w-md">
          <video
            ref={videoRef}
            width={320}
            height={240}
            autoPlay
            className="rounded-xl border-2 border-indigo-100 shadow-md bg-black"
          />
          <canvas ref={canvasRef} width={640} height={480} style={{ display: "none" }} />
          <div className="flex gap-5 mt-3">
            <button
              onClick={() => checkAttendance("IN")}
              disabled={loading}
              className={`px-8 py-2.5 rounded-xl font-bold text-lg shadow-lg transition focus:outline-none focus:ring-4 focus:ring-indigo-300 ${
                loading ? "bg-indigo-300 cursor-not-allowed text-white" : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {loading ? "Checking in..." : "Check In"}
            </button>
            <button
              onClick={() => checkAttendance("OUT")}
              disabled={loading}
              className={`px-8 py-2.5 rounded-xl font-bold text-lg shadow-lg transition focus:outline-none focus:ring-4 focus:ring-gray-300 ${
                loading ? "bg-gray-300 cursor-not-allowed text-white" : "bg-gray-600 text-white hover:bg-gray-700"
              }`}
            >
              {loading ? "Checking out..." : "Check Out"}
            </button>
          </div>
        </div>
      </div>

      {/* --- Attendance Log --- */}
      <div className="w-full max-w-6xl px-2">
        <div className="bg-white shadow-2xl rounded-3xl border border-indigo-100 px-7 py-7 mb-10">
          <div className="flex flex-wrap items-center justify-between mb-4 gap-4">
            <h2 className="font-extrabold text-indigo-900 text-2xl tracking-tight font-inter">
              Attendance Log
            </h2>
            <input
              className="rounded-xl border border-gray-200 px-3 py-2 text-base bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
              placeholder="Search name, location, or date..."
              value={search}
              onChange={handleSearch}
              style={{ minWidth: 240 }}
            />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-gray-100 shadow">
            <table className="w-full text-base border-collapse font-inter">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-50 to-white text-indigo-900">
                  <th className="border-b p-3 font-bold text-left">Photo</th>
                  <th className="border-b p-3 font-bold text-left">Name</th>
                  <th className="border-b p-3 font-bold text-left">Date</th>
                  <th className="border-b p-3 font-bold text-left">Time</th>
                  <th className="border-b p-3 font-bold text-left">Location</th>
                  <th className="border-b p-3 font-bold text-left">Map</th>
                  <th className="border-b p-3 font-bold text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-gray-400 font-semibold text-lg">
                      No log found.
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((l, i) => (
                    <tr key={i} className="even:bg-indigo-50/20 hover:bg-indigo-50/60 transition">
                      <td className="p-2 text-center">
                        <img
                          src={"data:image/jpeg;base64," + l.image_base64}
                          alt=""
                          width={56}
                          height={40}
                          className="rounded-xl border-2 border-indigo-100 shadow object-cover"
                          style={{ objectFit: "cover" }}
                        />
                      </td>
                      <td className="p-2 text-gray-900 font-bold">{l.name}</td>
                      <td className="p-2 text-gray-800 font-medium">{l.date}</td>
                      <td className="p-2 text-gray-800 font-medium">{l.time}</td>
                      <td className="p-2 text-gray-800 max-w-[260px] break-words font-medium">
                        {l.place_name ? l.place_name : "-"}
                      </td>
                      <td className="p-2 w-44">
                        {l.latitude && l.longitude ? (
                          <iframe
                            width="180"
                            height="90"
                            loading="lazy"
                            style={{ borderRadius: 10, border: "1.5px solid #c7d2fe" }}
                            src={`https://maps.google.com/maps?q=${l.latitude},${l.longitude}&z=15&output=embed`}
                            allowFullScreen
                          ></iframe>
                        ) : (
                          <span className="text-gray-300">-</span>
                        )}
                      </td>
                      <td className="p-2 font-bold text-center">
                        <span
                          className={`px-4 py-2 rounded-full text-xs font-bold tracking-wide shadow ${
                            l.status === "IN"
                              ? "bg-indigo-600 text-white"
                              : "bg-gray-600 text-white"
                          }`}
                        >
                          {l.status === "IN" ? "Check In" : "Check Out"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {/* Pagination Controls */}
          {pageCount > 1 && (
            <div className="flex justify-end items-center gap-2 mt-6">
              <button
                className="px-2 py-1 rounded border border-gray-300 text-gray-500 bg-white disabled:opacity-60"
                onClick={() => handleChangePage(page - 1)}
                disabled={page === 0}
              >{"<"}</button>
              <span className="text-gray-700 text-base select-none">
                Page <span className="font-bold">{page + 1}</span> of {pageCount}
              </span>
              <button
                className="px-2 py-1 rounded border border-gray-300 text-gray-500 bg-white disabled:opacity-60"
                onClick={() => handleChangePage(page + 1)}
                disabled={page + 1 >= pageCount}
              >{">"}</button>
            </div>
          )}
        </div>
      </div>
      <footer className="mt-10 mb-2 text-gray-400 text-xs text-center select-none font-inter">
        © {new Date().getFullYear()} Minimal Face Attendance App
      </footer>
      <style jsx global>{`
        body, .font-inter {
          font-family: 'Inter', 'Prompt', 'Noto Sans Thai', sans-serif;
        }
      `}</style>
    </div>
  );
}
