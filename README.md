# Face Recognition Attendance Web App

🎬 Demo Video

[![Watch the demo](https://img.youtube.com/vi/rfLc-Wl0ojI/hqdefault.jpg)](https://www.youtube.com/watch?v=rfLc-Wl0ojI)

A web-based system for **attendance management using face recognition**, combining FastAPI (Python) as backend and Next.js (React) as frontend.  
Supports real-time check-in/check-out with webcam, geolocation, and photo evidence. Suitable for small organizations, schools, or teams wanting to automate attendance with modern web technologies.

---

## 🚀 Features

- **Face Recognition:** Check-in/out with face detection.
- **Live Webcam Capture:** Take a photo directly from browser.
- **Geolocation Tracking:** Logs latitude and longitude at check-in.
- **Image Evidence:** Stores base64 photo with each attendance log.
- **Attendance Log Table:** Browse, search, and manage logs.
- **Image Management:** Upload/manage user reference images.
- **Fast & Modern UI:** Responsive, built with Next.js and Tailwind CSS.

---

## 🖥️ Tech Stack

- **Frontend:** Next.js (React), Tailwind CSS
- **Backend:** FastAPI (Python)
- **Database:** SQLite
- **Image Processing:** face_recognition, OpenCV
- **Others:** CORS, RESTful API

---

## 🏁 Getting Started

### 1. Clone the repository

```bash
# Clone this repository
git clone https://github.com/yourusername/webapp-facerec-checkin-work.git

# Move into the project directory
cd webapp-facerec-checkin-work
```

### 2. Build and Run container 
```bash
# Build the Docker images
docker compose build

# Start the containers in detached mode
docker compose up -d
```

### 3. Open your browser
- **Backend runs at:** http://localhost:8000
- **Frontend runs at:** http://localhost:3000

---

## 💡 How to Use
1. **Upload reference images or snapshort you face** (photos of users) via Image Management manu.
2. **Click Check-in/Check-out** via Check-in/out manu (webcam, allow location access.) 
3. **System will recognize face, log name, time, status, coordinates, and store the photo. and show log data in table down side**
4. **Go to Attendance Log menu to manage all attendancelog.**

---

## 📂 Project Structure

```bash
webapp-facerec-checkin-work/
├── backend/
│   ├── app.py
│   ├── MyFacerec.py
│   ├── requirements.txt
│   └── attendance.db (auto-generated)
├── frontend/
│   ├── package.json
│   ├── pages/
│   ├── components/
│   └── public/
├── images/
│   └── (user reference images)
├── .gitignore
├── README.md
└── ...
```

---

## 🧑‍💻 Example Usage

Reference Image Management

- Go to the **Image Management** page.
- Upload clear reference photos for each user (one face per image).
- These images will be used for facial recognition during attendance.
> *Tip: Each image should clearly show the user's face and contain only one person.*

Check-in/Check-out via Face Recognition

- Navigate to the **Attendance** page.
- Click **Check-in** or **Check-out**.
- The app will open your webcam. Center your face in the camera, then capture.
- If your face matches a reference, the system will log your name, time, status, coordinates, and a snapshot.
> *If no face is recognized, or the face is not in the system, an error will be shown.*

Attendance Log Management

- Go to the **Attendance Logs** page.
- View, search, or filter attendance records in a table.
- Each record displays name, date, time, status, location, and a link to the snapshot image.
- Can edit and delete logs.

---

## ⚠️ Notes

- Use modern browsers for best webcam/location support.
- Reference images should be clear, with only one face per image.
- If using on server, set CORS and environmental variables as needed.
- For production, configure SSL/HTTPS for location accuracy.

---

## 📝 Quick Summary
- All-in-one attendance web app with face recognition.
- Realtime, accurate, easy-to-use.
- Modern stack (FastAPI + Next.js + Tailwind).
- Free for educational/non-commercial use.
