'use client';
import React, { useState, useRef, useEffect } from "react";

type ImgType = { name: string, filename: string, url: string };

const PAGE_SIZE = 6;

export default function ImagesManagementPage() {
  const [mode, setMode] = useState<"upload"|"webcam">("upload");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File|null>(null);
  const [images, setImages] = useState<ImgType[]>([]);
  const [editIdx, setEditIdx] = useState<number|null>(null);
  const [editName, setEditName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string|null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Alert state
  const [alert, setAlert] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // --- Confirm dialog state ---
  const [confirmDelete, setConfirmDelete] = useState<null | { idx: number, filename: string }>(null);

  // Webcam
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showAlert = (type: "success" | "error", message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 2500);
  };

  // Fetch image list
  const fetchImages = async () => {
    try {
      const res = await fetch("http://localhost:8000/all-images");
      const data = await res.json();
      setImages(data.images);
    } catch {
      showAlert("error", "Cannot fetch images from server.");
    }
  };

  useEffect(() => { fetchImages(); }, []);

  // Upload handler
  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || (mode === "upload" && !file)) {
      setError("Please enter a name and select an image.");
      showAlert("error", "Please enter a name and select an image.");
      return;
    }
    setLoading(true); setError(null);
    const formData = new FormData();
    formData.append("name", name);
    if (mode === "upload") formData.append("file", file!);
    else if (mode === "webcam") {
      const ctx = canvasRef.current?.getContext("2d");
      ctx?.drawImage(videoRef.current!, 0, 0, 320, 240);
      const blob = await new Promise<Blob|null>(resolve =>
        canvasRef.current?.toBlob(resolve, "image/jpeg")
      );
      if (!blob) {
        setError("Failed to capture image.");
        showAlert("error", "Failed to capture image.");
        setLoading(false);
        return;
      }
      formData.append("file", blob, "webcam.jpg");
    }
    try {
      const res = await fetch("http://localhost:8000/add-image", { method: "POST", body: formData });
      if (res.ok) {
        setName(""); setFile(null); fetchImages();
        showAlert("success", "Image uploaded successfully.");
      } else {
        showAlert("error", "Upload failed.");
      }
    } catch {
      showAlert("error", "Upload failed.");
    }
    setLoading(false);
  };

  // Webcam start/stop
  useEffect(() => {
    if (mode !== "webcam") return;
    if (navigator.mediaDevices.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ video: true }).then(stream => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    }
    return () => {
      if (videoRef.current && videoRef.current.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach(t=>t.stop());
        videoRef.current.srcObject = null;
      }
    };
  }, [mode]);

  // Action handler
  const handleEdit = (idx: number) => {
    setEditIdx(idx); setEditName(images[idx].name);
  };
  const saveEdit = async (idx: number) => {
    const formData = new FormData();
    formData.append("filename", filteredImages[idx].filename);
    formData.append("new_name", editName);
    try {
      const res = await fetch("http://localhost:8000/edit-image", { method: "POST", body: formData });
      if (res.ok) {
        setEditIdx(null); fetchImages();
        showAlert("success", "Name updated successfully.");
      } else {
        showAlert("error", "Update failed.");
      }
    } catch {
      showAlert("error", "Update failed.");
    }
  };

  // --- Use this for Delete ---
  const askDeleteImage = (idx: number) => {
    setConfirmDelete({ idx, filename: filteredImages[idx].filename });
  };
  const doDeleteImage = async () => {
    if (!confirmDelete) return;
    const { idx, filename } = confirmDelete;
    const formData = new FormData();
    formData.append("filename", filename);
    try {
      const res = await fetch("http://localhost:8000/delete-image", { method: "POST", body: formData });
      if (res.ok) {
        fetchImages();
        showAlert("success", "Image deleted.");
      } else {
        showAlert("error", "Delete failed.");
      }
    } catch {
      showAlert("error", "Delete failed.");
    }
    setConfirmDelete(null);
  };

  // Custom File Input
  const handleFileBtnClick = () => fileInputRef.current?.click();

  // Pagination & Search
  const filteredImages = images.filter(img => 
    img.name.toLowerCase().includes(search.toLowerCase())
  );
  const pageCount = Math.ceil(filteredImages.length / PAGE_SIZE);
  const pagedImages = filteredImages.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);

  useEffect(() => { setPage(1); }, [search, images]);

  // --- Prevent background scroll when confirm shown ---
  useEffect(() => {
    if (confirmDelete) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => { document.body.style.overflow = ""; };
  }, [confirmDelete]);

  return (
    <div className="min-h-screen bg-gradient-to-tr from-indigo-50 via-blue-50 to-white flex flex-col items-center pt-8 font-sans px-2">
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

      {/* PROFESSIONAL DELETE CONFIRM DIALOG */}
      {confirmDelete && (
        <div className="fixed z-50 inset-0 flex items-center justify-center bg-black/40">
          <div className="bg-white shadow-2xl rounded-2xl p-7 max-w-xs w-full text-center relative">
            <div className="mb-3">
              <span className="inline-flex items-center justify-center rounded-full bg-rose-100 text-rose-600 mb-2" style={{width:46, height:46}}>
                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </span>
              <div className="font-bold text-lg mb-1">Delete this employee?</div>
              <div className="text-gray-500 text-sm mb-2">{filteredImages[confirmDelete.idx]?.name}</div>
            </div>
            <div className="flex justify-center gap-4 mt-3">
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-gray-100 text-gray-600 hover:bg-gray-200 transition"
                onClick={() => setConfirmDelete(null)}
              >Cancel</button>
              <button
                className="px-5 py-2 rounded-lg font-semibold bg-rose-600 text-white hover:bg-rose-700 transition shadow"
                onClick={doDeleteImage}
              >Delete</button>
            </div>
          </div>
        </div>
      )}

      <h1 className="text-3xl font-bold text-indigo-900 mb-6 tracking-tight">Image Management</h1>
      {/* Section 1 */}
      <div className="w-full max-w-xl bg-white rounded-2xl p-8 shadow-xl border border-gray-100 mb-10">
        <div className="flex gap-2 mb-6">
          <button type="button"
            className={`px-5 py-2 rounded-xl font-semibold transition focus:ring-2 focus:ring-indigo-200 ${
              mode==="upload" ? "bg-indigo-600 text-white shadow-md" : "bg-white text-indigo-700 border border-indigo-200"
            }`}
            onClick={()=>setMode("upload")}
          >Upload File</button>
          <button type="button"
            className={`px-5 py-2 rounded-xl font-semibold transition focus:ring-2 focus:ring-indigo-200 ${
              mode==="webcam" ? "bg-indigo-600 text-white shadow-md" : "bg-white text-indigo-700 border border-indigo-200"
            }`}
            onClick={()=>setMode("webcam")}
          >Camera Capture</button>
        </div>
        <form onSubmit={handleUpload} className="flex flex-col gap-4">
          <input
            type="text"
            className="rounded-xl border-2 border-indigo-200 focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 px-4 py-3 text-gray-900 text-lg font-medium placeholder:font-normal placeholder:text-gray-400 shadow-sm"
            placeholder="Enter image name"
            value={name}
            onChange={e=>setName(e.target.value)}
            autoFocus
          />
          {mode==="upload" ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e=>setFile(e.target.files?.[0]||null)}
              />
              <button type="button"
                className="px-6 py-2 rounded-lg border-2 border-indigo-400 bg-indigo-100 text-indigo-800 font-semibold hover:bg-indigo-200 transition"
                onClick={handleFileBtnClick}
              >
                {file ? file.name : "Select image file"}
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center">
              <video ref={videoRef} width={320} height={240} autoPlay
                className="rounded-xl border border-gray-300 bg-black shadow-md" />
              <canvas ref={canvasRef} width={320} height={240} style={{display:"none"}} />
            </div>
          )}
          {error && <div className="text-red-500 font-semibold">{error}</div>}
          <button disabled={loading}
            className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl px-8 py-3 font-bold shadow-lg disabled:bg-indigo-300 transition text-lg"
          >
            {loading ? "Saving..." : "Save"}
          </button>
        </form>
      </div>
      {/* Section 2 */}
      <div className="w-full max-w-4xl bg-white p-8 rounded-2xl border border-gray-100 shadow-xl">
        <div className="flex flex-col md:flex-row items-center justify-between mb-4 gap-4">
          <h2 className="text-xl font-semibold text-indigo-900 tracking-tight">All Employees</h2>
          <input
            type="text"
            placeholder="Search image name..."
            className="rounded-lg border px-4 py-2 text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-100 shadow-sm"
            value={search}
            onChange={e=>setSearch(e.target.value)}
            style={{minWidth:220}}
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-base rounded-lg overflow-hidden">
            <thead>
              <tr className="bg-indigo-50 text-indigo-900 text-left">
                <th className="py-2 px-3 font-bold">Image</th>
                <th className="py-2 px-3 font-bold">Name</th>
                <th className="py-2 px-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedImages.map((img, idx) => (
                <tr key={img.filename} className="even:bg-gray-50 group hover:bg-indigo-50/60 transition">
                  <td className="py-2 px-3">
                    <img src={`http://localhost:8000/image/${img.filename}`} alt={img.name}
                      className="rounded-xl border-2 border-indigo-100 w-20 h-14 object-cover shadow-sm"
                    />
                  </td>
                  <td className="py-2 px-3 font-semibold text-gray-800">
                    {editIdx===((page-1)*PAGE_SIZE+idx)
                      ? (
                        <input
                          className="border-2 border-indigo-200 rounded-lg px-3 py-1 text-base focus:outline-none focus:border-indigo-400"
                          value={editName}
                          onChange={e=>setEditName(e.target.value)}
                          autoFocus
                        />
                      ) : img.name}
                  </td>
                  <td className="py-2 px-3 text-right space-x-2">
                    {editIdx===((page-1)*PAGE_SIZE+idx) ? (
                      <>
                        <button className="inline-block px-4 py-1.5 rounded-lg font-medium bg-green-500 text-white shadow hover:bg-green-600 transition"
                          onClick={()=>saveEdit((page-1)*PAGE_SIZE+idx)}>
                          Save
                        </button>
                        <button className="inline-block px-4 py-1.5 rounded-lg font-medium bg-gray-400 text-white shadow hover:bg-gray-500 transition"
                          onClick={()=>setEditIdx(null)}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="inline-block px-4 py-1.5 rounded-lg font-medium bg-indigo-500 text-white shadow hover:bg-indigo-600 transition"
                          onClick={()=>handleEdit((page-1)*PAGE_SIZE+idx)}>
                          Edit
                        </button>
                        <button className="inline-block px-4 py-1.5 rounded-lg font-medium bg-red-500 text-white shadow hover:bg-red-600 transition"
                          onClick={()=>askDeleteImage((page-1)*PAGE_SIZE+idx)}>
                          Delete
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {pagedImages.length===0 && (
                <tr>
                  <td colSpan={3} className="text-center py-8 text-gray-400">No image</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {/* Pagination */}
        <div className="flex justify-between items-center mt-6">
          <span className="text-gray-500 text-sm">
            {filteredImages.length > 0
              ? `Showing ${((page-1)*PAGE_SIZE)+1}-${Math.min(page*PAGE_SIZE,filteredImages.length)} of ${filteredImages.length} items`
              : "No items"}
          </span>
          <div className="flex gap-2">
            <button
              onClick={()=>setPage(p=>Math.max(1,p-1))}
              disabled={page===1}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 font-medium hover:bg-indigo-100 disabled:opacity-40"
            >Previous</button>
            {[...Array(pageCount)].map((_,i)=>(
              <button key={i}
                onClick={()=>setPage(i+1)}
                className={`px-3 py-1.5 rounded-lg font-medium transition ${
                  page===i+1
                  ? "bg-indigo-500 text-white shadow"
                  : "bg-gray-100 text-gray-700 hover:bg-indigo-100"
                }`}
              >{i+1}</button>
            ))}
            <button
              onClick={()=>setPage(p=>Math.min(pageCount,p+1))}
              disabled={page===pageCount||pageCount===0}
              className="px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600 font-medium hover:bg-indigo-100 disabled:opacity-40"
            >Next</button>
          </div>
        </div>
      </div>
    </div>
  );
}
