# MyFacerec.py
# ============================================================
#  Pluggable face detection + recognition pipeline
#
#  Detector:  "scrfd"      → InsightFace SCRFD (detect ONLY)
#             "retinaface" → retina-face package (detect ONLY)
#
#  Encoder:   "arcface"    → InsightFace ArcFace 512-d (encode ONLY)
#             "dlib"       → face_recognition 128-d   (encode ONLY)
#
#  Detect and Encode are fully independent — benchmark separately.
# ============================================================

import cv2
import os
import glob
import time
import numpy as np
from collections import defaultdict


# Default tolerance per encoder
DEFAULT_TOLERANCE = {
    "arcface": 0.25,   # cosine similarity threshold (>= means match)
    "dlib":    0.5,   # euclidean distance threshold (< means match)
}


class MyFacerec:

    VALID_DETECTORS = ("scrfd", "retinaface")
    VALID_ENCODERS = ("arcface", "dlib")

    def __init__(self, detector="scrfd", encoder="arcface", **kwargs):
        # ── Config ─────────────────────────────────────────
        self.detector_type = detector if detector in self.VALID_DETECTORS else "scrfd"
        self.encoder_type = encoder if encoder in self.VALID_ENCODERS else "arcface"
        self.tolerance = kwargs.get("tolerance", DEFAULT_TOLERANCE.get(self.encoder_type, 0.5))
        self.frame_resizing = kwargs.get("frame_resizing", 0.75) #1.0
        self.det_thresh = kwargs.get("det_thresh", 0.3)
        self.det_size = kwargs.get("det_size", (640, 640))
        self.min_face_px = kwargs.get("min_face_px", 16)
        self.use_clahe = kwargs.get("use_clahe", True)
        self.required_hits = kwargs.get("required_hits", 1)

        # ── Known faces ────────────────────────────────────
        self.known_embeddings = []
        self.known_names = []
        self.hit_counter = defaultdict(int)

        # ── Benchmark (last call) ──────────────────────────
        self.last_detect_ms = 0
        self.last_encode_ms = 0
        self.last_total_ms = 0

        # ── Model handles ──────────────────────────────────
        self._insight_app = None        # FaceAnalysis
        self._scrfd_det = None          # SCRFD det model (extracted)
        self._rec_model = None          # ArcFace rec model (extracted)
        self._retinaface_module = None  # retina-face package
        self._face_rec_lib = None       # face_recognition module

        self._load_models()

    # ─────────────────────────────────────────────────────────
    #  MODEL LOADING
    # ─────────────────────────────────────────────────────────
    def _load_models(self):
        print(f"[FaceRec] Init: detector={self.detector_type}  encoder={self.encoder_type}  tolerance={self.tolerance}")
        self._load_insightface()
        if self.detector_type == "retinaface":
            self._load_retinaface()
        if self.encoder_type == "dlib":
            self._load_dlib()

    def _load_insightface(self):
        try:
            from insightface.app import FaceAnalysis
            self._insight_app = FaceAnalysis(
                name="buffalo_l",
                allowed_modules=["detection", "recognition"],
                providers=["CPUExecutionProvider"],
            )
            self._insight_app.prepare(
                ctx_id=-1,
                det_size=self.det_size,
                det_thresh=self.det_thresh,
            )

            # Extract SCRFD det model
            if hasattr(self._insight_app, "det_model") and self._insight_app.det_model is not None:
                self._scrfd_det = self._insight_app.det_model
                print(f"[FaceRec] SCRFD extracted OK (det_size={self.det_size} thresh={self.det_thresh})")
            else:
                print("[FaceRec] WARNING: det_model not found on FaceAnalysis")

            # Extract ArcFace rec model
            model_list = self._insight_app.models
            if isinstance(model_list, dict):
                model_list = model_list.values()
            for m in model_list:
                if hasattr(m, "taskname") and m.taskname == "recognition":
                    self._rec_model = m
                    break
            if self._rec_model:
                print("[FaceRec] ArcFace rec model extracted OK")
            else:
                print("[FaceRec] WARNING: ArcFace rec model not found")

        except Exception as e:
            print(f"[FaceRec] InsightFace load FAILED: {e}")
            raise RuntimeError(f"InsightFace init failed: {e}")

    def _load_retinaface(self):
        try:
            from retinaface import RetinaFace as RF
            self._retinaface_module = RF
            print("[FaceRec] RetinaFace (retina-face) loading... first run downloads weights")
            dummy = np.zeros((64, 64, 3), dtype=np.uint8)
            _ = RF.detect_faces(dummy, threshold=0.9)
            print("[FaceRec] RetinaFace loaded OK")
        except ImportError:
            print("[FaceRec] retina-face not installed (pip install retina-face)")
            print("[FaceRec] Falling back to SCRFD")
            self._retinaface_module = None
            self.detector_type = "scrfd"
        except Exception as e:
            print(f"[FaceRec] RetinaFace init error: {e}")
            self._retinaface_module = None
            self.detector_type = "scrfd"

    def _load_dlib(self):
        try:
            import face_recognition
            self._face_rec_lib = face_recognition
            print("[FaceRec] face_recognition (dlib) loaded OK")
        except ImportError:
            print("[FaceRec] face_recognition not installed (pip install face_recognition)")
            print("[FaceRec] Falling back to ArcFace")
            self.encoder_type = "arcface"
            self.tolerance = DEFAULT_TOLERANCE["arcface"]

    # ─────────────────────────────────────────────────────────
    #  CLAHE
    # ─────────────────────────────────────────────────────────
    @staticmethod
    def _enhance(frame_bgr):
        lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        l = clahe.apply(l)
        return cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)

    # ─────────────────────────────────────────────────────────
    #  LOAD ENCODING IMAGES
    # ─────────────────────────────────────────────────────────
    def load_encoding_images(self, images_path):
        self.known_embeddings = []
        self.known_names = []

        image_files = glob.glob(os.path.join(images_path, "*.*"))
        print(f"[FaceRec] {len(image_files)} files. Encoding with '{self.encoder_type}'...")

        for img_path in image_files:
            try:
                img = cv2.imread(img_path)
                if img is None:
                    continue
                basename = os.path.basename(img_path)
                filename, ext = os.path.splitext(basename)
                if ext.lower() not in (".jpg", ".jpeg", ".png", ".bmp", ".webp"):
                    continue

                enhanced = self._enhance(img) if self.use_clahe else img
                emb = self._encode_reference(enhanced)

                if emb is None:
                    h, w = enhanced.shape[:2]
                    if max(h, w) < 400:
                        scale = 400 / max(h, w)
                        up = cv2.resize(enhanced, None, fx=scale, fy=scale,
                                        interpolation=cv2.INTER_CUBIC)
                        emb = self._encode_reference(up)

                if emb is None:
                    print(f"  x No face: {filename}")
                    continue

                self.known_embeddings.append(emb)
                self.known_names.append(filename)
                print(f"  OK {filename} ({self.encoder_type} {emb.shape[0]}-d)")

            except Exception as e:
                print(f"  x {img_path}: {e}")

        print(f"[FaceRec] {len(self.known_names)} faces loaded: {self.known_names}")

    def _encode_reference(self, img_bgr):
        """Encode a single reference image — uses full pipeline for best quality."""
        if self.encoder_type == "arcface":
            # Use app.get() for reference (detect+encode in one shot is fine here)
            faces = self._insight_app.get(img_bgr)
            if not faces:
                return None
            best = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
            if best.embedding is None:
                return None
            emb = best.embedding.copy()
            return emb / np.linalg.norm(emb)

        elif self.encoder_type == "dlib":
            rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
            encs = self._face_rec_lib.face_encodings(rgb)
            return encs[0] if encs else None

        return None

    # ─────────────────────────────────────────────────────────
    #  DETECT + RECOGNIZE (main runtime pipeline)
    # ─────────────────────────────────────────────────────────
    def detect_known_faces(self, frame):
        t_start = time.time()

        if not self.known_embeddings:
            return np.array([]), []

        # ── Preprocess ──────────────────────────────────────
        if self.frame_resizing != 1.0:
            proc = cv2.resize(frame, (0, 0),
                              fx=self.frame_resizing, fy=self.frame_resizing,
                              interpolation=cv2.INTER_AREA)
        else:
            proc = frame.copy()

        if self.use_clahe:
            proc = self._enhance(proc)

        # ════════════════════════════════════════════════════
        #  STEP 1: DETECT ONLY (timed separately)
        # ════════════════════════════════════════════════════
        t_det = time.time()

        if self.detector_type == "scrfd":
            det_results = self._detect_scrfd_only(proc)
        elif self.detector_type == "retinaface":
            det_results = self._detect_retinaface_only(proc)
        else:
            det_results = []

        self.last_detect_ms = round((time.time() - t_det) * 1000)
        print(f"[Detect] {len(det_results)} faces ({self.detector_type}: {self.last_detect_ms}ms)")

        # ════════════════════════════════════════════════════
        #  STEP 2: ENCODE + COMPARE (timed separately)
        # ════════════════════════════════════════════════════
        t_enc = time.time()

        face_locations = []
        face_names = []
        known_matrix = np.array(self.known_embeddings)

        for det in det_results:
            bbox = det["bbox"]
            kps = det.get("kps")
            x1, y1, x2, y2 = [int(v) for v in bbox]
            w, h = x2 - x1, y2 - y1

            if w < self.min_face_px or h < self.min_face_px:
                continue

            location = (y1, x2, y2, x1)
            face_locations.append(location)

            # Encode
            emb = self._encode_runtime(proc, bbox, kps)

            if emb is None:
                face_names.append("Unknown")
                continue

            # Compare
            name, score = self._compare(emb, known_matrix)
            face_names.append(f"{name} {score}".strip())

        self.last_encode_ms = round((time.time() - t_enc) * 1000)
        self.last_total_ms = round((time.time() - t_start) * 1000)

        print(f"[Encode] {self.encoder_type}: {self.last_encode_ms}ms  |  Total: {self.last_total_ms}ms")

        # ── Scale back ──────────────────────────────────────
        face_locations = np.array(face_locations)
        if len(face_locations) > 0 and self.frame_resizing != 1.0:
            face_locations = (face_locations / self.frame_resizing).astype(int)

        return (face_locations.astype(int) if len(face_locations) > 0
                else np.array([])), face_names

    # ─────────────────────────────────────────────────────────
    #  DETECTORS (detect ONLY — no encoding)
    # ─────────────────────────────────────────────────────────
    def _detect_scrfd_only(self, img_bgr):
        """SCRFD detection ONLY — does NOT run ArcFace."""
        if self._scrfd_det is None:
            return []

        try:
            bboxes, kpss = self._scrfd_det.detect(img_bgr, input_size=self.det_size)
        except Exception as e:
            print(f"[SCRFD] detect error: {e}")
            return []

        results = []
        if bboxes is None or len(bboxes) == 0:
            return results

        for i in range(bboxes.shape[0]):
            score = float(bboxes[i, 4]) if bboxes.shape[1] > 4 else 0
            kps = kpss[i] if kpss is not None and i < len(kpss) else None
            results.append({
                "bbox": bboxes[i, :4].astype(int),
                "kps": kps,
                "det_score": score,
            })
        return results

    def _detect_retinaface_only(self, img_bgr):
        """RetinaFace detection ONLY — does NOT run any encoding."""
        if self._retinaface_module is None:
            return self._detect_scrfd_only(img_bgr)

        RF = self._retinaface_module
        img_rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
        resp = RF.detect_faces(img_rgb, threshold=self.det_thresh)

        results = []
        if not isinstance(resp, dict):
            return results

        for key, face_data in resp.items():
            area = face_data.get("facial_area", [])
            if len(area) < 4:
                continue
            x1, y1, x2, y2 = [int(v) for v in area]
            score = float(face_data.get("score", 0))
            lm = face_data.get("landmarks", {})
            kps = None
            if lm:
                try:
                    kps = np.array([
                        lm.get("left_eye", [0, 0]),
                        lm.get("right_eye", [0, 0]),
                        lm.get("nose", [0, 0]),
                        lm.get("mouth_left", [0, 0]),
                        lm.get("mouth_right", [0, 0]),
                    ], dtype=np.float32)
                except Exception:
                    kps = None

            results.append({
                "bbox": np.array([x1, y1, x2, y2]),
                "kps": kps,
                "det_score": score,
            })
        return results

    # ─────────────────────────────────────────────────────────
    #  ENCODERS (encode ONLY — no detection)
    # ─────────────────────────────────────────────────────────
    def _encode_runtime(self, img_bgr, bbox, kps):
        if self.encoder_type == "arcface":
            return self._encode_arcface_only(img_bgr, bbox, kps)
        elif self.encoder_type == "dlib":
            return self._encode_dlib_only(img_bgr, bbox)
        return None

    def _encode_arcface_only(self, img_bgr, bbox, kps):
        """ArcFace encoding ONLY — uses pre-extracted rec model, NOT app.get()."""
        if self._rec_model is None:
            return None
        try:
            from insightface.app.common import Face

            face = Face(bbox=np.array(bbox, dtype=np.float32))
            if kps is not None:
                face.kps = np.array(kps, dtype=np.float32)
            else:
                x1, y1, x2, y2 = bbox
                w, h = x2 - x1, y2 - y1
                face.kps = np.array([
                    [x1 + w * 0.3, y1 + h * 0.35],
                    [x1 + w * 0.7, y1 + h * 0.35],
                    [x1 + w * 0.5, y1 + h * 0.55],
                    [x1 + w * 0.35, y1 + h * 0.75],
                    [x1 + w * 0.65, y1 + h * 0.75],
                ], dtype=np.float32)

            self._rec_model.get(img_bgr, face)

            if face.embedding is not None:
                emb = face.embedding.copy()
                return emb / np.linalg.norm(emb)
        except Exception as e:
            print(f"[ArcFace] encode error: {e}")
        return None

    def _encode_dlib_only(self, img_bgr, bbox):
        """dlib encoding ONLY — uses face_recognition API."""
        if self._face_rec_lib is None:
            return None
        x1, y1, x2, y2 = [int(v) for v in bbox]
        rgb = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
        location = [(y1, x2, y2, x1)]
        encs = self._face_rec_lib.face_encodings(rgb, location)
        return encs[0] if encs else None

    # ─────────────────────────────────────────────────────────
    #  COMPARISON
    # ─────────────────────────────────────────────────────────
    def _compare(self, emb, known_matrix):
        """
        ArcFace: cosine similarity → match if sim >= tolerance (higher = better)
        dlib:    euclidean distance → match if dist < tolerance (lower = better)
        """
        # ── ArcFace (cosine similarity) ─────────────────────
        if self.encoder_type == "arcface":
            sims = np.dot(known_matrix, emb)
            best_idx = np.argmax(sims)
            best_sim = float(sims[best_idx])

            name = "Unknown"
            score = ""

            print(f"  -> {self.known_names[best_idx]}  sim={best_sim:.3f}  thr={self.tolerance:.3f}")

            if best_sim >= self.tolerance:
                candidate = self.known_names[best_idx]
                self.hit_counter[candidate] += 1
                if self.hit_counter[candidate] >= self.required_hits:
                    name = candidate
                score = f"{best_sim:.2f}"

            return name, score

        # ── dlib (euclidean distance) ───────────────────────
        else:
            dists = self._face_rec_lib.face_distance(known_matrix, emb)
            best_idx = np.argmin(dists)
            best_dist = float(dists[best_idx])

            name = "Unknown"
            score = ""

            print(f"  -> {self.known_names[best_idx]}  dist={best_dist:.3f}  thr={self.tolerance:.3f}")

            if best_dist <= self.tolerance:
                candidate = self.known_names[best_idx]
                self.hit_counter[candidate] += 1
                if self.hit_counter[candidate] >= self.required_hits:
                    name = candidate
                score = f"{best_dist:.2f}"

            return name, score

    # ─────────────────────────────────────────────────────────
    #  CONFIG API
    # ─────────────────────────────────────────────────────────
    def get_config(self):
        return {
            "detector": self.detector_type,
            "encoder": self.encoder_type,
            "tolerance": self.tolerance,
            "tolerance_default": DEFAULT_TOLERANCE.get(self.encoder_type, 0.5),
            "frame_resizing": self.frame_resizing,
            "det_thresh": self.det_thresh,
            "det_size": list(self.det_size),
            "min_face_px": self.min_face_px,
            "use_clahe": self.use_clahe,
            "required_hits": self.required_hits,
            "known_faces_count": len(self.known_names),
            "known_names": self.known_names,
            "retinaface_available": self._retinaface_module is not None,
            "dlib_available": self._face_rec_lib is not None,
            "last_detect_ms": self.last_detect_ms,
            "last_encode_ms": self.last_encode_ms,
            "last_total_ms": self.last_total_ms,
        }

    def set_config(self, **kwargs):
        need_reload_models = False
        need_re_encode = False

        if "detector" in kwargs and kwargs["detector"] != self.detector_type:
            new_det = kwargs["detector"]
            if new_det in self.VALID_DETECTORS:
                self.detector_type = new_det
                need_reload_models = True

        if "encoder" in kwargs and kwargs["encoder"] != self.encoder_type:
            new_enc = kwargs["encoder"]
            if new_enc in self.VALID_ENCODERS:
                self.encoder_type = new_enc
                need_reload_models = True
                need_re_encode = True
                # Auto-set tolerance default for new encoder (unless user specified)
                if "tolerance" not in kwargs:
                    self.tolerance = DEFAULT_TOLERANCE.get(new_enc, 0.5)
                    print(f"[Config] Auto tolerance for {new_enc}: {self.tolerance}")

        for key in ("tolerance", "frame_resizing", "det_thresh",
                     "min_face_px", "required_hits"):
            if key in kwargs:
                setattr(self, key, float(kwargs[key]) if key != "required_hits"
                        else int(kwargs[key]))

        if "use_clahe" in kwargs:
            self.use_clahe = bool(kwargs["use_clahe"])

        if "det_size" in kwargs:
            ds = kwargs["det_size"]
            if isinstance(ds, (list, tuple)) and len(ds) == 2:
                self.det_size = tuple(ds)
                need_reload_models = True

        if need_reload_models:
            self._load_models()

        self.hit_counter = defaultdict(int)
        return self.get_config(), need_re_encode

    def reset_hits(self):
        self.hit_counter = defaultdict(int)