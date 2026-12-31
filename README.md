# Backend API — Sistem Pencatatan Poin Pelanggaran & Prestasi SMKN Pringsurat

> Panduan lengkap seluruh sistem (Backend + Web Frontend + Mobile Flutter + Resep Edit Fitur Mandiri) tersedia di **[README.md utama](../README.md)**.

REST API backend berbasis **Node.js**, **Express.js**, **MongoDB Atlas (Mongoose)**, **JWT RBAC**, algoritma **KNN**, dan **Firebase Admin SDK (FCM)** — berjalan di port **`3000`**.

## Menjalankan Server

```powershell
cd backend
npm install
npm run seed:superadmin   # buat akun default superadmin (aman dijalankan berulang)
npm start
```

Cek status server: `http://localhost:3000/health` → `{"status":"ok","dbState":1}`.

## Environment Variables (`backend/.env`)

```env
PORT=3000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/pui_smkn_pringsurat
JWT_SECRET=rahasia_sistem_poin_pelanggaran
# Opsional untuk deploy cloud (pengganti file lokal firebase-config.json):
# FIREBASE_SERVICE_ACCOUNT=<isi JSON atau Base64 service account Firebase>
```

## NPM Scripts

- `npm start` — Menjalankan `node server.js` (`0.0.0.0:3000`)
- `npm run seed:superadmin` — Seeder akun default `superadmin` (`superadmin` / `Superadmin@123`)
- `npm run seed:superadmin-master` — Seeder data master awal Superadmin
- `npm run migrate:achievements` — Migrasi data pengurangan poin dari `violationrules` ke koleksi `achievements`

## Koleksi MongoDB (8 Collections)

1. `users` (`models/User.js`) — role: `superadmin`, `guru_bk`, `admin`, `wali_kelas`, `sekretaris`, `orang_tua`
2. `classes` (`models/Class.js`) — data kelas & arsip
3. `students` (`models/Student.js`) — biodata siswa & `total_points`
4. `schedules` (`models/Schedule.js`) — jadwal pelajaran per kelas
5. `attendances` (`models/Attendance.js`) — presensi harian (jadwal `Istirahat` dikecualikan)
6. `violationrules` (`models/ViolationRule.js`) — aturan pelanggaran (`Ringan`, `Sedang`, `Berat`)
7. `achievements` (`models/Achievement.js`) — master prestasi & pengurangan poin (`Akademik`, `Organisasi`, `Lomba`, `Lainnya`)
8. `violations` (`models/Violation.js`) — log pelanggaran (`rule_id`) & prestasi (`achievement_id`)

## Prefix Endpoint Utama

| Prefix | File Route | Keterangan |
|---|---|---|
| `/api/auth` | `routes/authRoutes.js` | Login (`Remember Me` 30d/1d) & Register orang tua |
| `/api/users` | `routes/userRoutes.js` | Profil, ganti password, `fcmToken`, assign kelas/siswa |
| `/api/classes` | `routes/classRoutes.js` | CRUD kelas |
| `/api/students` | `routes/studentRoutes.js` | CRUD siswa + kontak WA wali kelas |
| `/api/schedules` | `routes/scheduleRoutes.js` | CRUD jadwal (terurut jam paling pagi) |
| `/api/attendances` | `routes/attendanceRoutes.js` | Input & rekap presensi |
| `/api/violation-rules` | `routes/violationRuleRoutes.js` | CRUD aturan pelanggaran |
| `/api/achievements` | `routes/achievementRoutes.js` | CRUD master prestasi |
| `/api/violations` | `routes/violationRoutes.js` | Catat pelanggaran/prestasi + update poin + push notif FCM |
| `/api/bk` | `routes/bkRoutes.js` | Klasifikasi kerawanan siswa KNN (`utils/knn.js`) |
| `/api/superadmin` | `routes/superadminRoutes.js` | Panel khusus Superadmin (Staff, Kelas, Wali Murid) |
