const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const User = require('../models/User');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const seedSuperadmin = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI tidak ditemukan di file .env');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Terhubung ke MongoDB...');

    // Pastikan hanya ada tepat 1 akun SUPERADMIN di sistem
    const existingSuperadmin = await User.findOne({ role: 'superadmin' });
    if (existingSuperadmin) {
      console.log(
        `Akun SUPERADMIN utama sudah tersedia (username: "${existingSuperadmin.username}"). Tidak membuat akun duplikat.`
      );
      return;
    }

    const username = (process.env.SUPERADMIN_USERNAME || 'superadmin').trim();
    const password = process.env.SUPERADMIN_PASSWORD || 'Superadmin@123';
    const fullName = (process.env.SUPERADMIN_FULL_NAME || 'Superadmin Sistem').trim();

    const usernameConflict = await User.findOne({ username });
    if (usernameConflict) {
      throw new Error(
        `Username "${username}" sudah digunakan oleh akun dengan role "${usernameConflict.role}". Setel SUPERADMIN_USERNAME lain di .env.`
      );
    }

    const superadmin = new User({
      username,
      full_name: fullName,
      password,
      role: 'superadmin',
      is_active: true
    });

    await superadmin.save();
    console.log('Akun SUPERADMIN default berhasil dibuat!');
    console.log(`  Username : ${username}`);
    console.log(`  Password : ${password}`);
    console.log('  Catatan  : Segera ganti password default setelah login pertama.');
  } catch (error) {
    console.error('Gagal menjalankan seeder SUPERADMIN:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seedSuperadmin();
