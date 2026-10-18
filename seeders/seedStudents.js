const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const Student = require('../models/Student');
const Class = require('../models/Class');

// Load environment variables
dotenv.config({ path: path.resolve(__dirname, '../.env') });

// Data untuk nama dummy
const firstNames = ["Budi", "Agus", "Siti", "Dewi", "Eko", "Joko", "Rina", "Sari", "Andi", "Fitri", "Hadi", "Ika", "Maya", "Gita", "Roni", "Yanto", "Putra", "Putri", "Wati", "Wawan", "Dian", "Fahmi", "Aris", "Siska", "Rendra", "Soni"];
const lastNames = ["Santoso", "Wijaya", "Kusuma", "Lestari", "Pratama", "Nugroho", "Wahyuni", "Setiawan", "Hidayat", "Saputra", "Rahayu", "Purnomo", "Handayani", "Wibowo", "Susanto", "Maulana", "Gunawan"];

const seedStudents = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Berhasil terhubung ke MongoDB Atlas...');

    // 1. Bersihkan data siswa lama
    console.log('Menghapus data siswa lama...');
    await Student.deleteMany({});
    console.log('Data siswa lama berhasil dihapus.');

    // 2. Ambil semua data kelas
    const allClasses = await Class.find({}).sort({ name: 1 }); // Urutkan kelas agar NIS lebih rapi
    if (allClasses.length === 0) {
      console.log('Tidak ada data kelas ditemukan. Silakan jalankan seeder kelas terlebih dahulu.');
      mongoose.connection.close();
      return;
    }
    console.log(`${allClasses.length} data kelas ditemukan.`);

    let allStudents = [];
    let nisCounter = 1001; // Mulai NIS dari 1001

    // 3. Loop untuk setiap kelas
    console.log('Membuat data siswa untuk setiap kelas...');
    for (const cls of allClasses) {
      // 4. Loop sebanyak 32 kali untuk membuat siswa per kelas
      for (let i = 0; i < 32; i++) {
        const randomFirstName = firstNames[Math.floor(Math.random() * firstNames.length)];
        const randomLastName = lastNames[Math.floor(Math.random() * lastNames.length)];

        const studentData = {
          nis: String(nisCounter),
          name: `${randomFirstName} ${randomLastName}`,
          class_id: cls._id,
          total_points: 0,
          parrent_phone: "", // Sesuai permintaan, 'parrent_phone' dengan string kosong
        };

        allStudents.push(studentData);
        nisCounter++;
      }
    }
    console.log(`Total ${allStudents.length} data siswa dummy berhasil dibuat.`);

    // 5. Simpan semua siswa ke database
    console.log('Menyimpan semua data siswa ke database...');
    await Student.insertMany(allStudents);
    console.log('Semua data siswa berhasil disimpan!');

    console.log('\n🎉 Proses Seeding Siswa Selesai! 🎉');

  } catch (error) {
    console.error('Terjadi error saat proses seeding siswa:', error);
  } finally {
    await mongoose.connection.close();
    console.log('Koneksi ke database ditutup.');
  }
};

seedStudents();