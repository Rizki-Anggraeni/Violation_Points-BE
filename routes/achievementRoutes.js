const express = require('express');
const router = express.Router();
const Achievement = require('../models/Achievement');
const authMiddleware = require('../models/authMiddleware');

router.use(authMiddleware);

// Pemisahan hak akses: SUPERADMIN tidak memiliki akses ke data operasional prestasi BK
router.use((req, res, next) => {
  if (req.user?.role === 'superadmin') {
    return res.status(403).json({
      message: 'Akses ditolak. SUPERADMIN tidak memiliki akses ke data operasional prestasi.'
    });
  }
  next();
});

// Hanya admin & guru_bk yang bisa menambah/mengubah/menghapus master prestasi
const checkModificationRole = (req, res, next) => {
  const { role } = req.user;
  const isModificationRequest = ['POST', 'PUT', 'DELETE'].includes(req.method);
  const allowedRolesForModification = ['admin', 'guru_bk', 'bk'];

  if (isModificationRequest && !allowedRolesForModification.includes(role)) {
    return res.status(403).json({ message: 'Anda tidak memiliki izin untuk mengubah data prestasi.' });
  }
  next();
};
router.use(checkModificationRole);

// GET: Ambil semua data prestasi
router.get('/', async (req, res) => {
  try {
    const achievements = await Achievement.find().sort({ points_reduction: 1, achievement_name: 1 });
    res.status(200).json(achievements);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET: Ambil prestasi berdasarkan ID
router.get('/:id', async (req, res) => {
  try {
    const achievement = await Achievement.findById(req.params.id);
    if (!achievement) return res.status(404).json({ message: 'Data prestasi tidak ditemukan' });
    res.status(200).json(achievement);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST: Tambah prestasi baru
router.post('/', async (req, res) => {
  try {
    const { achievement_name, points_reduction, category } = req.body;
    const achievement = new Achievement({
      achievement_name,
      points_reduction: Math.abs(Number(points_reduction)),
      category: category || 'Lainnya'
    });
    const saved = await achievement.save();
    res.status(201).json(saved);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT: Update prestasi
router.put('/:id', async (req, res) => {
  try {
    const payload = { ...req.body };
    if (payload.points_reduction !== undefined) {
      payload.points_reduction = Math.abs(Number(payload.points_reduction));
    }
    const updated = await Achievement.findByIdAndUpdate(req.params.id, payload, {
      new: true,
      runValidators: true
    });
    if (!updated) return res.status(404).json({ message: 'Data prestasi tidak ditemukan' });
    res.status(200).json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// DELETE: Hapus prestasi
router.delete('/:id', async (req, res) => {
  try {
    const deleted = await Achievement.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: 'Data prestasi tidak ditemukan' });
    res.status(200).json({ message: 'Data prestasi berhasil dihapus' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
