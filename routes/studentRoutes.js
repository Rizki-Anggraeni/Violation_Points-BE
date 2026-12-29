const express = require('express');
const router = express.Router();
const Student = require('../models/Student');
const User = require('../models/User');
const authMiddleware = require('../models/authMiddleware');
const mongoose = require('mongoose');

// Semua endpoint di bawah ini wajib menggunakan token JWT
router.use(authMiddleware);

// Pemisahan hak akses: SUPERADMIN tidak memiliki akses ke data operasional siswa harian
router.use((req, res, next) => {
    if (req.user?.role === 'superadmin') {
        return res.status(403).json({
            message: 'Akses ditolak. SUPERADMIN tidak memiliki akses ke data operasional siswa.'
        });
    }
    next();
});

// Middleware proteksi untuk membatasi modifikasi data siswa (hanya admin & guru BK)
const checkModificationRole = (req, res, next) => {
    const allowedRoles = ['admin', 'guru_bk', 'bk'];
    if (['POST', 'PUT', 'DELETE'].includes(req.method) && !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ message: 'Anda tidak memiliki izin untuk memodifikasi data siswa.' });
    }
    next();
};
router.use(checkModificationRole);

// GET: Ambil semua data siswa
router.get('/', async (req, res) => {
    try {
        let query = {};
        
        // Ambil data user terbaru langsung dari database (mengatasi token stale)
        const dbUser = await User.findById(req.user.id || req.user._id);
        const userRole = dbUser ? dbUser.role : req.user.role;
        const studentId = dbUser ? dbUser.student_id : req.user.student_id;
        const classId = dbUser ? dbUser.class_id : req.user.class_id;

        if (userRole === 'orang_tua') {
            if (!studentId) {
                return res.status(200).json([]);
            }
            
            query._id = { $in: studentId };
        } else if (userRole === 'wali_kelas' || userRole === 'sekretaris') {
            if (!classId) {
                return res.status(200).json([]); // Cegah fetch data jika belum punya kelas
            }
            query.class_id = classId;
        }
        const students = await Student.find(query).populate('class_id', 'name').lean();

        if (userRole === 'orang_tua' && students.length > 0) {
            const classIds = [
                ...new Set(
                    students
                        .map((s) => (s.class_id?._id ? String(s.class_id._id) : (s.class_id ? String(s.class_id) : null)))
                        .filter(Boolean)
                )
            ];

            if (classIds.length > 0) {
                const homeroomTeachers = await User.find({
                    role: 'wali_kelas',
                    class_id: { $in: classIds },
                    is_active: { $ne: false }
                })
                    .select('username full_name phone class_id')
                    .lean();

                const teacherByClass = new Map(
                    homeroomTeachers.map((t) => [String(t.class_id), t])
                );

                const enriched = students.map((s) => {
                    const cId = s.class_id?._id ? String(s.class_id._id) : (s.class_id ? String(s.class_id) : null);
                    const teacher = cId ? teacherByClass.get(cId) : null;
                    return {
                        ...s,
                        homeroom_teacher: teacher
                            ? {
                                name: teacher.full_name || teacher.username || 'Wali Kelas',
                                phone: teacher.phone || ''
                            }
                            : null
                    };
                });
                return res.status(200).json(enriched);
            }
        }

        res.status(200).json(students);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET: Ambil satu siswa berdasarkan ID
router.get('/:id', async (req, res) => {
    try {
        // Cek jika role orang_tua mencoba akses data siswa lain
        if (req.user.role === 'orang_tua' && req.params.id !== req.user.student_id?.toString()) {
            return res.status(403).json({ message: 'Akses ditolak. Anda hanya bisa melihat data anak Anda sendiri.' });
        }
        
        const student = await Student.findById(req.params.id).populate('class_id');
        if (!student) return res.status(404).json({ message: 'Siswa tidak ditemukan' });
        
        // Cek jika role wali_kelas mencoba akses data siswa di luar kelasnya
        if (req.user.role === 'wali_kelas' && student.class_id._id.toString() !== req.user.class_id?.toString()) {
            return res.status(403).json({ message: 'Akses ditolak. Siswa ini bukan dari kelas Anda.' });
        }
        res.status(200).json(student);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST: Tambah siswa baru
router.post('/', async (req, res) => {
    try {
        const student = new Student(req.body);
        const savedStudent = await student.save();
        res.status(201).json(savedStudent);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT: Update siswa
router.put('/:id', async (req, res) => {
    try {
        const updatedStudent = await Student.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!updatedStudent) return res.status(404).json({ message: 'Siswa tidak ditemukan' });
        res.status(200).json(updatedStudent);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE: Hapus siswa
router.delete('/:id', async (req, res) => {
    try {
        const deletedStudent = await Student.findByIdAndDelete(req.params.id);
        if (!deletedStudent) return res.status(404).json({ message: 'Siswa tidak ditemukan' });
        res.status(200).json({ message: 'Siswa berhasil dihapus' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;