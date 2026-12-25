const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');
const User = require('../models/User');
const Class = require('../models/Class');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const STAFF_ROLES = ['guru_bk', 'wali_kelas', 'sekretaris'];

const formatDefaultStaffName = (username) => {
  if (!username) return 'Staff';
  const cleaned = username.replace(/[-_]+/g, ' ').trim();
  return cleaned
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase();
      if (['bk', 'dkv', 'dpib', 'tjkt', 'tkp', 'x', 'xi', 'xii'].includes(lower)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
};

const seedSuperadminMasterData = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      throw new Error('MONGODB_URI tidak ditemukan di file .env');
    }

    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Terhubung ke MongoDB...');

    // 1. Lengkapi metadata seluruh akun staff (guru_bk, wali_kelas, sekretaris)
    const staffAccounts = await User.find({ role: { $in: STAFF_ROLES } });
    let updatedStaffCount = 0;

    for (const acc of staffAccounts) {
      let changed = false;
      if (!acc.full_name || acc.full_name.trim() === '') {
        acc.full_name = formatDefaultStaffName(acc.username);
        changed = true;
      }
      if (typeof acc.is_active !== 'boolean') {
        acc.is_active = true;
        changed = true;
      }
      if (changed) {
        await acc.save();
        updatedStaffCount += 1;
      }
    }

    // 2. Lengkapi metadata data kelas yang sudah ada (tahun ajaran & status arsip)
    const defaultAcademicYear = (process.env.DEFAULT_ACADEMIC_YEAR || '2026/2027').trim();
    const classes = await Class.find();
    let updatedClassCount = 0;

    for (const cls of classes) {
      let changed = false;
      if (!cls.academic_year || cls.academic_year.trim() === '') {
        cls.academic_year = defaultAcademicYear;
        changed = true;
      }
      if (typeof cls.is_archived !== 'boolean') {
        cls.is_archived = false;
        changed = true;
      }
      if (changed) {
        await cls.save();
        updatedClassCount += 1;
      }
    }

    console.log('Sinkronisasi data master SUPERADMIN selesai:');
    console.log(`  - Akun Staff ditemukan : ${staffAccounts.length} (diperbarui: ${updatedStaffCount})`);
    console.log(`  - Data Kelas ditemukan : ${classes.length} (diperbarui: ${updatedClassCount})`);
  } catch (error) {
    console.error('Gagal menyinkronkan data master SUPERADMIN:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seedSuperadminMasterData();
