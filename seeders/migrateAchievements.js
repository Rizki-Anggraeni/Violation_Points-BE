require('dotenv').config();
const mongoose = require('mongoose');
const ViolationRule = require('../models/ViolationRule');
const Achievement = require('../models/Achievement');
const Violation = require('../models/Violation');

const DEFAULT_ACHIEVEMENTS = [
  { achievement_name: 'Peringkat 1-5 dikelas', points_reduction: 10, category: 'Akademik' },
  { achievement_name: 'Pengurus Kelas', points_reduction: 5, category: 'Organisasi' },
  { achievement_name: 'Pengurus OSIS / MPK', points_reduction: 15, category: 'Organisasi' },
  { achievement_name: 'Pengurus Ekstrakurikuler', points_reduction: 10, category: 'Organisasi' },
  { achievement_name: 'Juara Sekolah', points_reduction: 7, category: 'Lomba' },
  { achievement_name: 'Juara Kecamatan', points_reduction: 10, category: 'Lomba' },
  { achievement_name: 'Juara Kabupaten', points_reduction: 15, category: 'Lomba' },
  { achievement_name: 'Juara Provinsi', points_reduction: 20, category: 'Lomba' },
  { achievement_name: 'Juara Nasional', points_reduction: 25, category: 'Lomba' },
];

const inferCategory = (name = '') => {
  const lower = name.toLowerCase();
  if (lower.includes('peringkat') || lower.includes('ranking') || lower.includes('akademik')) return 'Akademik';
  if (lower.includes('pengurus') || lower.includes('osis') || lower.includes('mpk') || lower.includes('ekstra')) return 'Organisasi';
  if (lower.includes('juara') || lower.includes('lomba') || lower.includes('medali')) return 'Lomba';
  return 'Lainnya';
};

async function migrateAchievements() {
  const mongoURI = process.env.MONGODB_URI;
  if (!mongoURI) {
    console.error('Error: MONGODB_URI belum disetel di backend/.env');
    process.exit(1);
  }

  await mongoose.connect(mongoURI);
  console.log('Terhubung ke MongoDB Atlas. Memulai migrasi koleksi achievements...');

  // 1. Cari semua data pengurangan poin (points < 0) di koleksi violationrules
  const negativeRules = await ViolationRule.find({ points: { $lt: 0 } });
  let migratedCount = 0;
  let updatedViolationRefs = 0;

  for (const oldRule of negativeRules) {
    const achDoc = await Achievement.findOneAndUpdate(
      { achievement_name: oldRule.violation_name.trim() },
      {
        $setOnInsert: {
          achievement_name: oldRule.violation_name.trim(),
          points_reduction: Math.abs(Number(oldRule.points)),
          category: inferCategory(oldRule.violation_name),
        }
      },
      { upsert: true, new: true }
    );

    // 2. Perbarui semua dokumen di koleksi violations yang sempat merujuk rule lama ini
    const updateRes = await Violation.updateMany(
      { rule_id: oldRule._id },
      {
        $set: {
          achievement_id: achDoc._id,
          record_type: 'achievement',
          rule_id: null
        }
      }
    );
    updatedViolationRefs += updateRes.modifiedCount || 0;

    // 3. Hapus data prestasi lama dari koleksi violationrules
    await ViolationRule.findByIdAndDelete(oldRule._id);
    migratedCount++;
  }

  // 4. Pastikan 9 data prestasi default ada jika koleksi achievements masih kosong
  const existingCount = await Achievement.countDocuments();
  if (existingCount === 0) {
    await Achievement.insertMany(DEFAULT_ACHIEVEMENTS);
    console.log(`Koleksi achievements kosong -> menyisipkan ${DEFAULT_ACHIEVEMENTS.length} data prestasi default.`);
  }

  const finalAchievements = await Achievement.countDocuments();
  const finalViolationRules = await ViolationRule.countDocuments();

  console.log('Migrasi selesai!');
  console.log(`- Dipindahkan dari violationrules ke achievements : ${migratedCount}`);
  console.log(`- Referensi riwayat violations yang diperbarui    : ${updatedViolationRefs}`);
  console.log(`- Total dokumen di koleksi achievements sekarang  : ${finalAchievements}`);
  console.log(`- Total dokumen di koleksi violationrules sekarang: ${finalViolationRules}`);

  await mongoose.disconnect();
  process.exit(0);
}

migrateAchievements().catch((err) => {
  console.error('Migrasi gagal:', err);
  process.exit(1);
});
