const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path'); // Impor modul path
const Class = require('../models/Class');
const Schedule = require('../models/Schedule');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const seedAll = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Berhasil terhubung ke MongoDB Atlas...');

    // 1. Pembersihan Data Awal
    console.log('Menghapus semua data kelas dan jadwal lama...');
    await Class.deleteMany({});
    await Schedule.deleteMany({});
    console.log('Semua data kelas dan jadwal lama berhasil dihapus.');

    // 2. Buat master data untuk 24 kelas
    const levels = ['X', 'XI', 'XII'];
    const majors = [
      { name: 'Teknik Konstruksi dan Perumahan', short: 'TKP' },
      { name: 'Desain Pemodelan dan Informasi Bangunan', short: 'DPIB' },
      { name: 'Desain Komunikasi Visual', short: 'DKV' },
      { name: 'Teknik Jaringan Komputer dan Telekomunikasi', short: 'TJKT' }
    ];
    const classNumbers = [1, 2];

    const classesToCreate = [];
    levels.forEach(level => {
      majors.forEach(major => {
        classNumbers.forEach(num => {
          classesToCreate.push({
            name: `${level} ${major.short} (${major.name}) ${num}`
          });
        });
      });
    });

    console.log(`Membuat ${classesToCreate.length} data kelas master baru...`);
    const insertedClasses = await Class.insertMany(classesToCreate);
    console.log('Data kelas master berhasil disimpan.');

    // 2. Aturan Guru
    const teachers = {
      // Mapel Umum (2 guru per mapel)
      agama: ["Agus, S.Ag", "Siti, S.Ag"],
      pancasila: ["Budi, S.H", "Dewi, S.H"],
      bIndo: ["Eko, S.Pd", "Fitri, S.Pd"],
      matematika: ["Hadi, S.Pd", "Ika, S.Pd"],
      bInggris: ["Joko, M.Pd", "Rina, M.Pd"],
      sejarah: ["Andi, S.Pd", "Sari, S.Pd"],
      pjok: ["Roni, S.Pd", "Yanto, S.Pd"],
      informatika: ["Doni, S.Kom", "Ria, S.Kom"],
      ipas: ["Dr. Heri", "Dr. Mega"],
      seni: ["Maya, S.Sn", "Gita, S.Sn"],
      p5: "Tim P5",
      // Guru Produktif (1 guru per jurusan)
      TKP: "Ir. Bambang",
      DPIB: "Aris, S.T",
      DKV: "Rendra, M.Sn",
      TJKT: "Agung Rizki, S.Kom",
    };

    // 5. Alokasi Mata Pelajaran Spesifik
    const subjects = {
      TJKT: {
        X: ["Dasar Komputer dan Jaringan", "Pemrograman Dasar", "Dasar-dasar Telekomunikasi"],
        XI: ["Administrasi Sistem Jaringan", "Keamanan Jaringan", "Wireless & WAN"],
        XII: ["Teknologi Fiber Optic", "Konfigurasi Cloud Server", "Layanan VoIP"],
      },
      DPIB: {
        X: ["Teknik Dasar Gambar Manual", "Dasar Konstruksi Bangunan", "Ukur Tanah (Waterpass)"],
        XI: ["Aplikasi CAD 2D (AutoCAD)", "Pemodeling 3D (SketchUp/Blender)", "Konstruksi Bangunan Gedung"],
        XII: ["Estimasi Biaya & RAB", "Konstruksi Jalan dan Jembatan", "Aplikasi BIM (Revit/ArchiCAD)"],
      },
      TKP: {
        X: ["Gambar Teknik Manual", "Mekanika Teknik", "Dasar Konstruksi & Ukur Tanah"],
        XI: ["Perencanaan Bisnis Konstruksi & Properti", "Pelaksanaan Konstruksi Perumahan", "Estimasi Biaya Konstruksi"],
        XII: ["Pengawasan Konstruksi di Lapangan", "Pengelolaan Administrasi Bisnis Konstruksi", "Produk Kreatif & Kewirausahaan"],
      },
      DKV: {
        X: ["Dasar Seni Rupa", "Sketsa & Gambar Manual", "Dasar Desain Grafis"],
        XI: ["Desain Grafis (Layout & Teori Warna)", "Tipografi & Ilustrasi Digital", "Fotografi Dasar"],
        XII: ["Videografi & Penyuntingan Video", "Desain Media Interaktif & UI/UX", "Branding & Manajemen Proyek Desain"],
      }
    };

    console.log('Meng-generate jadwal mingguan untuk semua kelas...');
    let allGeneratedSchedules = [];

    insertedClasses.forEach((cls) => {
      const className = cls.name;
      const level = className.split(' ')[0];
      const majorShort = className.split(' ')[1];
      const classNum = parseInt(className.split(' ').pop());

      const guruUmumIdx = classNum - 1;
      const guruProduktif = teachers[majorShort];
      const mapelProduktif = subjects[majorShort][level];
      const classSchedules = [];

      // Definisikan antrian mapel umum untuk kelas ini
      const generalSubjects = [
        { subject: 'Pendidikan Agama', teacher: teachers.agama[guruUmumIdx] },
        { subject: 'Pendidikan Pancasila', teacher: teachers.pancasila[guruUmumIdx] },
        { subject: 'Bahasa Indonesia', teacher: teachers.bIndo[guruUmumIdx] },
        { subject: 'Matematika', teacher: teachers.matematika[guruUmumIdx] },
        { subject: 'Bahasa Inggris', teacher: teachers.bInggris[guruUmumIdx] },
        { subject: 'Sejarah', teacher: teachers.sejarah[guruUmumIdx] },
        { subject: 'PJOK', teacher: teachers.pjok[guruUmumIdx] },
        { subject: 'Informatika', teacher: teachers.informatika[guruUmumIdx] },
        { subject: 'Projek IPAS', teacher: teachers.ipas[guruUmumIdx] },
        { subject: 'Seni Budaya', teacher: teachers.seni[guruUmumIdx] },
        { subject: 'Projek P5', teacher: teachers.p5 },
      ];

      // --- HARI SENIN ---
      classSchedules.push(
        { subject: 'Upacara Bendera', teacher: '-', start_time: '07:00', end_time: '07:45' },
        { ...generalSubjects[0], start_time: '07:45', end_time: '09:15' }, // Mapel Umum 1
        { ...generalSubjects[1], start_time: '09:15', end_time: '10:45' }, // Mapel Umum 2
        { subject: 'Istirahat Pertama', teacher: '-', start_time: '10:45', end_time: '11:15' },
        { subject: mapelProduktif[0], teacher: guruProduktif, start_time: '11:15', end_time: '12:45' }, // Mapel Produktif Sesi 1
        { subject: 'Istirahat Kedua', teacher: '-', start_time: '12:45', end_time: '13:15' },
        { ...generalSubjects[2], start_time: '13:15', end_time: '14:45' }, // Mapel Umum 3
        { ...generalSubjects[3], start_time: '14:45', end_time: '16:00' }, // Mapel Umum 4
      );
      classSchedules.forEach(s => { s.day = 'Senin'; s.class_id = cls._id; });
      allGeneratedSchedules.push(...classSchedules);
      classSchedules.length = 0; // Kosongkan array untuk hari berikutnya

      // --- HARI SELASA ---
      classSchedules.push(
        { subject: mapelProduktif[1], teacher: guruProduktif, start_time: '07:00', end_time: '09:15' }, // Mapel Produktif Sesi 2
        { ...generalSubjects[4], start_time: '09:15', end_time: '10:45' }, // Mapel Umum 1
        { subject: 'Istirahat Pertama', teacher: '-', start_time: '10:45', end_time: '11:15' },
        { ...generalSubjects[5], start_time: '11:15', end_time: '12:45' }, // Mapel Umum 2
        { subject: 'Istirahat Kedua', teacher: '-', start_time: '12:45', end_time: '13:15' },
        { subject: mapelProduktif[0], teacher: guruProduktif, start_time: '13:15', end_time: '14:45' }, // Mapel Produktif Sesi 3 (Sesi 1 diulang)
        { ...generalSubjects[6], start_time: '14:45', end_time: '16:00' }, // Mapel Umum 3
      );
      classSchedules.forEach(s => { s.day = 'Selasa'; s.class_id = cls._id; });
      allGeneratedSchedules.push(...classSchedules);
      classSchedules.length = 0;

      // --- HARI RABU ---
      classSchedules.push(
        { subject: mapelProduktif[2], teacher: guruProduktif, start_time: '07:00', end_time: '09:15' }, // Mapel Produktif Sesi 2
        { ...generalSubjects[7], start_time: '09:15', end_time: '10:45' }, // Mapel Umum 1
        { subject: 'Istirahat Pertama', teacher: '-', start_time: '10:45', end_time: '11:15' },
        { ...generalSubjects[8], start_time: '11:15', end_time: '12:45' }, // Mapel Umum 2
        { subject: 'Istirahat Kedua', teacher: '-', start_time: '12:45', end_time: '13:15' },
        { subject: mapelProduktif[1], teacher: guruProduktif, start_time: '13:15', end_time: '14:45' }, // Mapel Produktif Sesi 3 (Sesi 2 diulang)
        { ...generalSubjects[9], start_time: '14:45', end_time: '16:00' }, // Mapel Umum 3
      );
      classSchedules.forEach(s => { s.day = 'Rabu'; s.class_id = cls._id; });
      allGeneratedSchedules.push(...classSchedules);
      classSchedules.length = 0;

      // --- HARI KAMIS ---
      classSchedules.push(
        { subject: mapelProduktif[0], teacher: guruProduktif, start_time: '07:00', end_time: '09:15' }, // Mapel Produktif Sesi 2
        { ...generalSubjects[1], start_time: '09:15', end_time: '10:45' }, // Mapel Umum 1
        { subject: 'Istirahat Pertama', teacher: '-', start_time: '10:45', end_time: '11:15' },
        { ...generalSubjects[2], start_time: '11:15', end_time: '12:45' }, // Mapel Umum 2
        { subject: 'Istirahat Kedua', teacher: '-', start_time: '12:45', end_time: '13:15' },
        { subject: mapelProduktif[2], teacher: guruProduktif, start_time: '13:15', end_time: '14:45' }, // Mapel Produktif Sesi 3 (Sesi 3 diulang)
        { ...generalSubjects[4], start_time: '14:45', end_time: '16:00' }, // Mapel Umum 3
      );
      classSchedules.forEach(s => { s.day = 'Kamis'; s.class_id = cls._id; });
      allGeneratedSchedules.push(...classSchedules);
      classSchedules.length = 0;

      // --- HARI JUMAT ---
      classSchedules.push(
        { ...generalSubjects[10], start_time: '07:00', end_time: '09:15' }, // Mapel Umum 1 (P5)
        { subject: 'Istirahat Pertama', teacher: '-', start_time: '09:15', end_time: '09:45' },
        { subject: mapelProduktif[1], teacher: guruProduktif, start_time: '09:45', end_time: '11:30' }, // Mapel Produktif Sesi 4
      );
      classSchedules.forEach(s => { s.day = 'Jumat'; s.class_id = cls._id; });
      allGeneratedSchedules.push(...classSchedules);
    });

    console.log(`Total ${allGeneratedSchedules.length} entri jadwal berhasil di-generate.`);

    // 6. Penyimpanan Massal
    console.log('Menyimpan semua jadwal ke database...');
    await Schedule.insertMany(allGeneratedSchedules);
    console.log('Semua data jadwal berhasil disimpan!');

    console.log('\n🎉 Proses Seeding Selesai! 🎉');

  } catch (error) {
    console.error('Terjadi error saat proses seeding:', error);
  } finally {
    // Tutup koneksi database
    await mongoose.connection.close();
    console.log('Koneksi ke database ditutup.');
  }
};

// Jalankan fungsi seeder
seedAll();