// 1. LOAD ENV VARIABLES PALING AWAL
require('dotenv').config();

// 2. IMPORT FIREBASE (Gaya Modern Modular)
const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');

// Muat kredensial Firebase dari environment variable (Railway/Cloud)
// atau fallback ke file lokal firebase-config.json saat development
function loadFirebaseServiceAccount() {
  const envCred = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (envCred && envCred.trim() !== '') {
    const raw = envCred.trim();
    const jsonText = raw.startsWith('{')
      ? raw
      : Buffer.from(raw, 'base64').toString('utf8');
    const parsed = JSON.parse(jsonText);
    if (parsed.private_key) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  }

  const localPath = path.join(__dirname, 'firebase-config.json');
  if (fs.existsSync(localPath)) {
    return require(localPath);
  }

  return null;
}

try {
  const serviceAccount = loadFirebaseServiceAccount();
  if (serviceAccount) {
    initializeApp({
      credential: cert(serviceAccount)
    });
    console.log('Firebase Admin SDK berhasil diinisialisasi.');
  } else {
    console.warn(
      'Peringatan: Kredensial Firebase tidak ditemukan (set FIREBASE_SERVICE_ACCOUNT atau sediakan firebase-config.json). Notifikasi FCM tidak aktif.'
    );
  }
} catch (firebaseErr) {
  console.error('Gagal menginisialisasi Firebase Admin SDK:', firebaseErr.message);
}

// 3. IMPORT CORE LIBRARY & CONFIG
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// 4. MIDDLEWARE
app.use(cors());
app.use(express.json());

// 5. ROUTES
const authRoutes = require('./routes/authRoutes');
app.use('/api/auth', authRoutes);

const userRoutes = require('./routes/userRoutes');
app.use('/api/users', userRoutes);

const classRoutes = require('./routes/classRoutes');
app.use('/api/classes', classRoutes);

const studentRoutes = require('./routes/studentRoutes');
app.use('/api/students', studentRoutes);

const scheduleRoutes = require('./routes/scheduleRoutes');
app.use('/api/schedules', scheduleRoutes);

const attendanceRoutes = require('./routes/attendanceRoutes');
app.use('/api/attendances', attendanceRoutes);

const violationRuleRoutes = require('./routes/violationRuleRoutes');
app.use('/api/violation-rules', violationRuleRoutes);

const achievementRoutes = require('./routes/achievementRoutes');
app.use('/api/achievements', achievementRoutes);

const violationRoutes = require('./routes/violationRoutes');
app.use('/api/violations', violationRoutes);

const bkRoutes = require('./routes/bkRoutes');
app.use('/api/bk', bkRoutes);

const superadminRoutes = require('./routes/superadminRoutes');
app.use('/api/superadmin', superadminRoutes);

// Base & Healthcheck Routes (Railway)
app.get('/', (req, res) => {
  res.json({ message: 'API Sistem Poin Pelanggaran Siswa berjalan' });
});

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    dbState: mongoose.connection.readyState
  });
});

// 6. KONEKSI DATABASE & JALANKAN SERVER
const mongoURI = process.env.MONGODB_URI;

if (!mongoURI) {
  console.error('Error: Environment variable MONGODB_URI belum disetel!');
  process.exit(1);
}

mongoose.connect(mongoURI)
  .then(() => {
    console.log('Koneksi ke MongoDB Atlas berhasil!');

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Server berjalan di port ${PORT} (0.0.0.0)`);
    });
  })
  .catch((err) => {
    console.error('Koneksi ke MongoDB gagal:', err);
    process.exit(1);
  });
