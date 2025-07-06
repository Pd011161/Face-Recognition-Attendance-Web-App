# import face_recognition
# import cv2
# import os
# import glob
# import numpy as np

# class MyFacerec:
#     def __init__(self):
#         self.known_face_encodings = []  # เก็บข้อมูลการเข้ารหัสใบหน้าที่รู้จัก
#         self.known_face_names = []  # เก็บชื่อของใบหน้าที่รู้จัก

#         # ปรับขนาดเฟรมให้เล็กลงเพื่อให้ประมวลผลได้เร็วขึ้น
#         self.frame_resizing = 0.25

#     def load_encoding_images(self, images_path):
#         """
#         โหลดและเข้ารหัสภาพใบหน้าจากโฟลเดอร์ที่กำหนด
#         :param images_path: เส้นทางไปยังโฟลเดอร์ที่เก็บภาพใบหน้า
#         """
#         # ดึงรายชื่อไฟล์ภาพทั้งหมดในโฟลเดอร์
#         images_path = glob.glob(os.path.join(images_path, "*.*"))
#         print("{} encoding images found.".format(len(images_path)))

#         # วนลูปโหลดภาพและเข้ารหัสใบหน้า
#         for img_path in images_path:
#             img = cv2.imread(img_path)  # อ่านภาพจากไฟล์
#             rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)  # แปลงภาพจาก BGR เป็น RGB

#             # ดึงชื่อไฟล์โดยไม่เอานามสกุล
#             basename = os.path.basename(img_path)
#             (filename, ext) = os.path.splitext(basename)

#             # เข้ารหัสใบหน้า
#             img_encoding = face_recognition.face_encodings(rgb_img)[0]

#             # เก็บข้อมูลใบหน้าและชื่อไฟล์
#             self.known_face_encodings.append(img_encoding)
#             self.known_face_names.append(filename)
#         print("Encoding images loaded")

#     def detect_known_faces(self, frame):
#         """
#         ตรวจจับใบหน้าจากเฟรมวิดีโอและเปรียบเทียบกับใบหน้าที่รู้จัก
#         :param frame: เฟรมวิดีโอที่ต้องการตรวจสอบ
#         :return: ตำแหน่งใบหน้าและชื่อที่ตรวจพบ
#         """
#         # ปรับขนาดเฟรมให้เล็กลงเพื่อเพิ่มความเร็วในการประมวลผล
#         small_frame = cv2.resize(frame, (0, 0), fx=self.frame_resizing, fy=self.frame_resizing)
        
#         # แปลงภาพจาก BGR เป็น RGB
#         rgb_small_frame = cv2.cvtColor(small_frame, cv2.COLOR_BGR2RGB)
        
#         # ค้นหาตำแหน่งใบหน้าและเข้ารหัสใบหน้าในเฟรมปัจจุบัน
#         face_locations = face_recognition.face_locations(rgb_small_frame)
#         face_encodings = face_recognition.face_encodings(rgb_small_frame, face_locations)

#         face_names = []
#         for face_encoding in face_encodings:
#             # ตรวจสอบว่าใบหน้าที่ตรวจพบนั้นตรงกับใบหน้าที่รู้จักหรือไม่
#             matches = face_recognition.compare_faces(self.known_face_encodings, face_encoding)
#             name = "Unknown"  # ตั้งค่าเริ่มต้นเป็น "Unknown"

#             # คำนวณระยะห่างระหว่างใบหน้าที่พบกับใบหน้าที่รู้จัก
#             face_distances = face_recognition.face_distance(self.known_face_encodings, face_encoding)
#             best_match_index = np.argmin(face_distances)  # ค้นหาดัชนีของใบหน้าที่มีระยะห่างน้อยที่สุด
            
#             # ถ้าใบหน้าที่ใกล้เคียงที่สุดตรงกับใบหน้าที่รู้จัก ให้ใช้ชื่อนั้น
#             if matches[best_match_index]:
#                 name = self.known_face_names[best_match_index]
            
#             face_names.append(name)  # เพิ่มชื่อเข้าไปในรายการ

#         # แปลงตำแหน่งใบหน้าให้สอดคล้องกับขนาดเฟรมเดิม
#         face_locations = np.array(face_locations)
#         face_locations = face_locations / self.frame_resizing
        
#         return face_locations.astype(int), face_names


import face_recognition
import cv2
import os
import glob
import numpy as np

class MyFacerec:
    def __init__(self):
        self.known_face_encodings = []  # เก็บข้อมูลการเข้ารหัสใบหน้าที่รู้จัก
        self.known_face_names = []  # เก็บชื่อของใบหน้าที่รู้จัก
        self.frame_resizing = 0.25

    def load_encoding_images(self, images_path):
        """
        โหลดและเข้ารหัสภาพใบหน้าจากโฟลเดอร์ที่กำหนด
        :param images_path: เส้นทางไปยังโฟลเดอร์ที่เก็บภาพใบหน้า
        """
        # RESET! เคลียร์ค่าเดิมก่อนโหลดใหม่ทุกครั้ง
        self.known_face_encodings = []
        self.known_face_names = []

        # ดึงรายชื่อไฟล์ภาพทั้งหมดในโฟลเดอร์
        images_path = glob.glob(os.path.join(images_path, "*.*"))
        print("{} encoding images found.".format(len(images_path)))

        for img_path in images_path:
            img = cv2.imread(img_path)
            if img is None:
                print(f"Cannot read image: {img_path}")
                continue
            rgb_img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)
            basename = os.path.basename(img_path)
            (filename, ext) = os.path.splitext(basename)

            try:
                encodings = face_recognition.face_encodings(rgb_img)
                if len(encodings) == 0:
                    print(f"No face found in image: {img_path}")
                    continue
                img_encoding = encodings[0]
                self.known_face_encodings.append(img_encoding)
                self.known_face_names.append(filename)
            except Exception as e:
                print(f"Error encoding image {img_path}: {e}")

        print("Encoding images loaded:", self.known_face_names)

    def detect_known_faces(self, frame):
        """
        ตรวจจับใบหน้าจากเฟรมวิดีโอและเปรียบเทียบกับใบหน้าที่รู้จัก
        :param frame: เฟรมวิดีโอที่ต้องการตรวจสอบ
        :return: ตำแหน่งใบหน้าและชื่อที่ตรวจพบ
        """
        small_frame = cv2.resize(frame, (0, 0), fx=self.frame_resizing, fy=self.frame_resizing)
        rgb_small_frame = cv2.cvtColor(small_frame, cv2.COLOR_BGR2RGB)

        face_locations = face_recognition.face_locations(rgb_small_frame)
        face_encodings = face_recognition.face_encodings(rgb_small_frame, face_locations)

        face_names = []
        for face_encoding in face_encodings:
            matches = face_recognition.compare_faces(self.known_face_encodings, face_encoding)
            name = "Unknown"

            face_distances = face_recognition.face_distance(self.known_face_encodings, face_encoding)
            if len(face_distances) > 0:
                best_match_index = np.argmin(face_distances)
                if matches[best_match_index]:
                    name = self.known_face_names[best_match_index]
            face_names.append(name)

        face_locations = np.array(face_locations)
        face_locations = face_locations / self.frame_resizing
        return face_locations.astype(int), face_names
