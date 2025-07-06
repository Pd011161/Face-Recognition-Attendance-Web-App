'use client';

import React, { useEffect, useState, ChangeEvent } from "react";

type LogType = {
  name: string;
  date: string;
  time: string;
  status: string;
  latitude: number;
  longitude: number;
  image_base64: string;
  place_name?: string;
};

const ROWS_PER_PAGE = 8;

// Reverse geocode (OpenStreetMap)
const reverseGeocode = async (lat: number, lng: number): Promise<string> => {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
  try {
    const res = await fetch(url, { headers: { 'Accept-Language': 'th,en' } });
    const data = await res.json();
    return data.display_name || "";
  } catch {
    return "";
  }
};

export default function AttendanceManagePage() {
  const [logs, setLogs] = useState<LogType[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [editFields, setEditFields] = useState<Partial<LogType>>({});
  const [loading, setLoading] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  // Alert state
  const [alert, setAlert] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Confirm dialog state
  const [confirmDelete, setConfirmDelete] = useState<null | { idx: number, log: LogType }>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const showAlert = (type: "success" | "error", message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 2400);
  };

  useEffect(() => { fetchLogs(); }, []);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const res = await fetch("http://localhost:8000/logs");
      const data = await res.json();
      setLogs(data.logs || []);
    } catch {
      setLogs([]);
      showAlert("error", "Failed to fetch logs");
    }
    setLoading(false);
  };

  const handleDeleteLog = (idx: number) => {
    setConfirmDelete({ idx, log: paginatedLogs[idx] });
  };

  const deleteLog = async () => {
    if (!confirmDelete) return;
    try {
      await fetch("http://localhost:8000/delete-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: confirmDelete.log.name,
          date: confirmDelete.log.date,
          time: confirmDelete.log.time,
          status: confirmDelete.log.status
        }),
      });
      fetchLogs();
      showAlert("success", "Log deleted.");
    } catch {
      showAlert("error", "Failed to delete log.");
    }
    setConfirmDelete(null);
  };

  const editLog = (idx: number) => {
    const log = paginatedLogs[idx];
    setEditIdx(idx);
    setEditFields({ ...log });
  };

  const saveEditLog = async () => {
    const original = paginatedLogs[editIdx!];
    try {
      await fetch("http://localhost:8000/edit-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          old: {
            name: original.name,
            date: original.date,
            time: original.time,
            status: original.status,
          },
          new: {
            name: editFields.name,
            date: editFields.date,
            time: editFields.time,
            status: editFields.status,
            place_name: editFields.place_name,
            latitude: editFields.latitude,
            longitude: editFields.longitude,
          }
        }),
      });
      setEditIdx(null);
      setEditFields({});
      fetchLogs();
      showAlert("success", "Log updated.");
    } catch {
      showAlert("error", "Failed to update log.");
    }
  };

  const handleDeleteAllLogs = () => setConfirmDeleteAll(true);

  const deleteAllLogs = async () => {
    setConfirmDeleteAll(false);
    setDeletingAll(true);
    try {
      await fetch("http://localhost:8000/delete-all-logs", { method: "POST" });
      showAlert("success", "All logs deleted.");
      fetchLogs();
    } catch {
      showAlert("error", "Failed to delete all logs.");
    }
    setDeletingAll(false);
  };

  const filteredLogs = logs.filter(l =>
    (l.name || "").toLowerCase().includes(search.toLowerCase()) ||
    (l.place_name || "").toLowerCase().includes(search.toLowerCase()) ||
    (l.date || "").includes(search)
  );
  const pageCount = Math.ceil(filteredLogs.length / ROWS_PER_PAGE);
  const paginatedLogs = filteredLogs.slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);

  const handleSearch = (e: ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    setPage(0);
  };

  const handleChangePage = (newPage: number) => setPage(newPage);

  // Update Place name when latitude/longitude changed
  const handleLatLngChange = async (field: "latitude" | "longitude", value: number) => {
    const newFields = { ...editFields, [field]: value };
    setEditFields(newFields);
    if (
      typeof newFields.latitude === "number" &&
      typeof newFields.longitude === "number" &&
      !isNaN(newFields.latitude) &&
      !isNaN(newFields.longitude)
    ) {
      const place = await reverseGeocode(newFields.latitude, newFields.longitude);
      setEditFields(f => ({ ...f, place_name: place }));
    }
  };

  // Prevent background scroll when confirm dialog open
  useEffect(() => {
    if (confirmDelete || confirmDeleteAll) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [confirmDelete, confirmDeleteAll]);

  return (
    <div className="min-h-screen bg-gradient-to-tr from-sky-50 via-white to-indigo-50 py-12 px-2 flex flex-col items-center font-sans">
      {/* ALERT */}
      {alert && (
        <div
          className={`fixed top-7 left-1/2 -translate-x-1/2 z-50 min-w-[260px] max-w-xs px-6 py-3 rounded-xl flex items-center gap-3 shadow-lg text-base
            ${alert.type === "success"
              ? "bg-emerald-100 border border-emerald-300 text-emerald-900"
              : "bg-rose-100 border border-rose-300 text-rose-900"
            }
          `}
        >
          {alert.type === "success" ? (
            <svg className="w-5 h-5 text-emerald-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg className="w-5 h-5 text-rose-500" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
          <span className="font-semibold">{alert.message}</span>
        </div>
      )}

      {/* CONFIRM DELETE SINGLE */}
      {confirmDelete && (
        <div className="fixed z-50 inset-0 flex items-center justify-center bg-black/40">
          <div className="bg-white shadow-2xl rounded-2xl p-7 max-w-xs w-full text-center relative">
            <div className="mb-3">
              <span className="inline-flex items-center justify-center rounded-full bg-rose-100 text-rose-600 mb-2" style={{width:46, height:46}}>
                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </span>
              <div className="font-bold text-lg mb-1">Delete this log?</div>
              <div className="text-gray-500 text-sm mb-2">{confirmDelete.log.name} / {confirmDelete.log.date} {confirmDelete.log.time}</div>
            </div>
            <div className="flex justify-center gap-4 mt-3">
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition"
                onClick={() => setConfirmDelete(null)}
              >Cancel</button>
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-rose-600 text-white hover:bg-rose-700 transition shadow"
                onClick={deleteLog}
              >Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE ALL */}
      {confirmDeleteAll && (
        <div className="fixed z-50 inset-0 flex items-center justify-center bg-black/40">
          <div className="bg-white shadow-2xl rounded-2xl p-7 max-w-xs w-full text-center relative">
            <div className="mb-3">
              <span className="inline-flex items-center justify-center rounded-full bg-rose-100 text-rose-600 mb-2" style={{width:46, height:46}}>
                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </span>
              <div className="font-bold text-lg mb-1">Delete all logs?</div>
              <div className="text-gray-500 text-sm mb-2">This cannot be undone.</div>
            </div>
            <div className="flex justify-center gap-4 mt-3">
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition"
                onClick={() => setConfirmDeleteAll(false)}
              >Cancel</button>
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-rose-600 text-white hover:bg-rose-700 transition shadow"
                onClick={deleteAllLogs}
                disabled={deletingAll}
              >{deletingAll ? "Deleting..." : "Delete All"}</button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full max-w-6xl mb-9 flex flex-col gap-4">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <h1 className="text-3xl font-extrabold text-indigo-800 tracking-tight font-inter">
            Attendance Log Management
          </h1>
          <div className="flex gap-3 items-center">
            <input
              className="rounded-xl border border-gray-200 px-3 py-2 text-base bg-white shadow-sm focus:outline-none focus:ring-2 focus:ring-sky-300"
              placeholder="Search name, location, or date..."
              value={search}
              onChange={handleSearch}
              style={{ minWidth: 230 }}
            />
            <button
              className="ml-2 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:bg-rose-200"
              onClick={handleDeleteAllLogs}
              disabled={deletingAll}
            >
              Delete All
            </button>
          </div>
        </div>
        <div className="bg-white border border-gray-100 rounded-3xl shadow-2xl p-6">
          <div className="overflow-x-auto rounded-2xl border border-gray-100 shadow">
            <table className="w-full text-base border-collapse font-inter">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-50 to-white text-indigo-900">
                  <th className="border-b p-3 font-bold text-left">Photo</th>
                  <th className="border-b p-3 font-bold text-left">Name</th>
                  <th className="border-b p-3 font-bold text-left">Date</th>
                  <th className="border-b p-3 font-bold text-left">Time</th>
                  <th className="border-b p-3 font-bold text-left">Latitude</th>
                  <th className="border-b p-3 font-bold text-left">Longitude</th>
                  <th className="border-b p-3 font-bold text-center">Status</th>
                  <th className="border-b p-3 font-bold text-center">Actions</th>
                </tr>
              </thead>
              <tbody>
                {paginatedLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-gray-400 font-semibold text-lg">
                      No log found.
                    </td>
                  </tr>
                ) : (
                  paginatedLogs.map((l, i) => (
                    <tr key={i} className="even:bg-sky-50/30 hover:bg-sky-100/60 transition">
                      <td className="p-2 text-center">
                        <img
                          src={"data:image/jpeg;base64," + l.image_base64}
                          alt=""
                          width={50}
                          height={38}
                          className="rounded-xl border border-indigo-100 shadow object-cover"
                          style={{ objectFit: "cover" }}
                        />
                      </td>
                      <td className="p-2 text-gray-900 font-bold">
                        {editIdx === i ? (
                          <input
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.name ?? ""}
                            onChange={e => setEditFields(f => ({ ...f, name: e.target.value }))}
                          />
                        ) : l.name}
                      </td>
                      <td className="p-2 text-gray-800 font-medium">
                        {editIdx === i ? (
                          <input
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.date ?? ""}
                            onChange={e => setEditFields(f => ({ ...f, date: e.target.value }))}
                          />
                        ) : l.date}
                      </td>
                      <td className="p-2 text-gray-800 font-medium">
                        {editIdx === i ? (
                          <input
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.time ?? ""}
                            onChange={e => setEditFields(f => ({ ...f, time: e.target.value }))}
                          />
                        ) : l.time}
                      </td>
                      <td className="p-2 text-gray-800 font-medium">
                        {editIdx === i ? (
                          <input
                            type="number"
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.latitude ?? ""}
                            onChange={e => handleLatLngChange("latitude", Number(e.target.value))}
                          />
                        ) : l.latitude}
                      </td>
                      <td className="p-2 text-gray-800 font-medium">
                        {editIdx === i ? (
                          <input
                            type="number"
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.longitude ?? ""}
                            onChange={e => handleLatLngChange("longitude", Number(e.target.value))}
                          />
                        ) : l.longitude}
                      </td>
                      <td className="p-2 text-center">
                        {editIdx === i ? (
                          <select
                            className="rounded-lg px-2 py-1 border border-indigo-200"
                            value={editFields.status ?? ""}
                            onChange={e => setEditFields(f => ({ ...f, status: e.target.value }))}
                          >
                            <option value="IN">Check In</option>
                            <option value="OUT">Check Out</option>
                          </select>
                        ) : (
                          <span className={`px-4 py-1 rounded-full text-xs font-bold tracking-wide shadow ${
                            l.status === "IN"
                              ? "bg-indigo-600 text-white"
                              : "bg-gray-600 text-white"
                          }`}>
                            {l.status === "IN" ? "Check In" : "Check Out"}
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-center">
                        {editIdx === i ? (
                          <div className="flex gap-1">
                            <button
                              className="px-3 py-1 rounded bg-sky-600 text-white hover:bg-sky-700 text-sm font-semibold"
                              onClick={saveEditLog}
                            >
                              Save
                            </button>
                            <button
                              className="px-3 py-1 rounded bg-gray-300 text-gray-700 hover:bg-gray-400 text-sm font-semibold"
                              onClick={() => { setEditIdx(null); setEditFields({}); }}
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex gap-1 justify-center">
                            <button
                              className="px-3 py-1 rounded bg-sky-500 hover:bg-sky-600 text-white text-sm font-semibold"
                              onClick={() => editLog(i)}
                            >
                              Edit
                            </button>
                            <button
                              className="px-3 py-1 rounded bg-rose-500 hover:bg-rose-700 text-white text-sm font-semibold"
                              onClick={() => handleDeleteLog(i)}
                            >
                              Delete
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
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
        © {new Date().getFullYear()} Face Attendance Management
      </footer>
      <style jsx global>{`
        body, .font-inter {
          font-family: 'Inter', 'Prompt', 'Noto Sans Thai', sans-serif;
        }
      `}</style>
    </div>
  );
}
