const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const User = require('../models/User');
const Class = require('../models/Class');
const Student = require('../models/Student');
const Schedule = require('../models/Schedule');
const authMiddleware = require('../models/authMiddleware');
const superadminMiddleware = require('./superadminMiddleware');

// Role staff yang diizinkan dikelola oleh SUPERADMIN (SUPERADMIN sendiri tidak termasuk & dikunci)
const ALLOWED_STAFF_ROLES = ['guru_bk', 'wali_kelas', 'sekretaris'];

const formatRoleLabel = (role) => {
    if (role === 'guru_bk') return 'Guru BK';
    if (role === 'wali_kelas') return 'Wali Kelas';
    if (role === 'sekretaris') return 'Sekretaris';
    return role;
};

// Semua endpoint di router ini wajib autentikasi JWT + role SUPERADMIN
router.use(authMiddleware);
router.use(superadminMiddleware);

// ============================================================================
// OVERVIEW MASTER DATA (Tanpa data operasional BK / KNN)
// ============================================================================
router.get('/overview', async (req, res) => {
    try {
        const [
            totalStaff,
            activeStaff,
            totalBk,
            totalWaliKelas,
            totalSekretaris,
            totalParents,
            activeParents,
            totalClasses,
            archivedClasses
        ] = await Promise.all([
            User.countDocuments({ role: { $in: ALLOWED_STAFF_ROLES } }),
            User.countDocuments({ role: { $in: ALLOWED_STAFF_ROLES }, is_active: { $ne: false } }),
            User.countDocuments({ role: 'guru_bk' }),
            User.countDocuments({ role: 'wali_kelas' }),
            User.countDocuments({ role: 'sekretaris' }),
            User.countDocuments({ role: 'orang_tua' }),
            User.countDocuments({ role: 'orang_tua', is_active: { $ne: false } }),
            Class.countDocuments(),
            Class.countDocuments({ is_archived: true })
        ]);

        res.status(200).json({
            staff: {
                total: totalStaff,
                active: activeStaff,
                inactive: totalStaff - activeStaff,
                guru_bk: totalBk,
                wali_kelas: totalWaliKelas,
                sekretaris: totalSekretaris
            },
            parents: {
                total: totalParents,
                active: activeParents,
                inactive: totalParents - activeParents
            },
            classes: {
                total: totalClasses,
                active: totalClasses - archivedClasses,
                archived: archivedClasses
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============================================================================
// CRUD KELOLA STAFF (Guru BK, Wali Kelas, Sekretaris)
// Kunci keamanan: SUPERADMIN tidak bisa ditambah, diubah, dinonaktifkan, atau dihapus dari sini
// ============================================================================

// GET: Daftar semua akun staff (guru_bk, wali_kelas, sekretaris)
router.get('/staff', async (req, res) => {
    try {
        const staffAccounts = await User.find({ role: { $in: ALLOWED_STAFF_ROLES } })
            .populate('class_id', 'name academic_year is_archived')
            .select('-password')
            .sort({ createdAt: -1 });
        res.status(200).json(staffAccounts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST: Tambah akun staff baru (hanya guru_bk, wali_kelas, sekretaris)
router.post('/staff', async (req, res) => {
    try {
        const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
        const fullName = typeof req.body.full_name === 'string' ? req.body.full_name.trim() : '';
        const phone = typeof req.body.phone === 'string' ? req.body.phone.trim() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';
        const role = typeof req.body.role === 'string' ? req.body.role.trim().toLowerCase() : '';
        const rawClassId = req.body.class_id || null;

        if (role === 'superadmin') {
            return res.status(403).json({ message: 'Akses ditolak. Akun SUPERADMIN tidak dapat dibuat dari aplikasi.' });
        }
        if (!ALLOWED_STAFF_ROLES.includes(role)) {
            return res.status(400).json({
                message: 'Role tidak valid. Pilih salah satu: Guru BK, Wali Kelas, atau Sekretaris.'
            });
        }
        if (!username) {
            return res.status(400).json({ message: 'Username wajib diisi.' });
        }
        if (password.length < 6) {
            return res.status(400).json({ message: 'Password minimal harus 6 karakter.' });
        }

        const existing = await User.findOne({ username });
        if (existing) {
            return res.status(400).json({ message: 'Username sudah digunakan oleh akun lain.' });
        }

        let assignedClassId = null;
        if (role === 'wali_kelas' || role === 'sekretaris') {
            if (rawClassId) {
                if (!mongoose.Types.ObjectId.isValid(rawClassId)) {
                    return res.status(400).json({ message: 'ID kelas tidak valid.' });
                }
                const classExists = await Class.findById(rawClassId);
                if (!classExists) {
                    return res.status(404).json({ message: 'Kelas yang dipilih tidak ditemukan.' });
                }
                // Aturan One-to-One untuk kelas yang sama pada role wali_kelas/sekretaris aktif
                const existingAssigned = await User.findOne({
                    role,
                    class_id: rawClassId,
                    is_active: { $ne: false }
                });
                if (existingAssigned) {
                    return res.status(400).json({
                        message: `Kelas "${classExists.name}" sudah memiliki ${formatRoleLabel(role)} aktif (${existingAssigned.full_name || existingAssigned.username}).`
                    });
                }
                assignedClassId = rawClassId;
            }
        }

        const newStaff = new User({
            username,
            full_name: fullName,
            phone,
            password,
            role,
            class_id: assignedClassId,
            is_active: true
        });

        await newStaff.save();
        const populated = await User.findById(newStaff._id)
            .populate('class_id', 'name academic_year is_archived')
            .select('-password');

        res.status(201).json({
            message: `Akun ${formatRoleLabel(role)} berhasil ditambahkan.`,
            data: populated
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT: Edit profil staff, role staff, penugasan kelas, status aktif, dan/atau reset password
router.put('/staff/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun staff tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Akun SUPERADMIN tidak dapat diubah melalui endpoint ini.' });
        }
        if (!ALLOWED_STAFF_ROLES.includes(account.role)) {
            return res.status(403).json({ message: 'Endpoint ini hanya dapat mengelola akun Staff (Guru BK, Wali Kelas, Sekretaris).' });
        }

        let nextRole = account.role;
        if (typeof req.body.role === 'string' && req.body.role.trim() !== '') {
            const requestedRole = req.body.role.trim().toLowerCase();
            if (requestedRole === 'superadmin') {
                return res.status(403).json({ message: 'Tidak dapat mengubah role akun menjadi SUPERADMIN.' });
            }
            if (!ALLOWED_STAFF_ROLES.includes(requestedRole)) {
                return res.status(400).json({ message: 'Role staff tidak valid.' });
            }
            nextRole = requestedRole;
        }

        if (typeof req.body.username === 'string') {
            const nextUsername = req.body.username.trim();
            if (!nextUsername) {
                return res.status(400).json({ message: 'Username tidak boleh kosong.' });
            }
            if (nextUsername !== account.username) {
                const conflict = await User.findOne({ username: nextUsername, _id: { $ne: account._id } });
                if (conflict) {
                    return res.status(400).json({ message: 'Username sudah digunakan oleh akun lain.' });
                }
                account.username = nextUsername;
            }
        }

        if (typeof req.body.full_name === 'string') {
            account.full_name = req.body.full_name.trim();
        }

        if (typeof req.body.phone === 'string') {
            account.phone = req.body.phone.trim();
        }

        const nextActive = typeof req.body.is_active === 'boolean'
            ? req.body.is_active
            : account.is_active !== false;

        // Penugasan kelas untuk wali_kelas / sekretaris (kosongkan jika role guru_bk)
        if (nextRole === 'guru_bk') {
            account.class_id = null;
        } else if (Object.prototype.hasOwnProperty.call(req.body, 'class_id')) {
            const rawClassId = req.body.class_id || null;
            if (!rawClassId) {
                account.class_id = null;
            } else {
                if (!mongoose.Types.ObjectId.isValid(rawClassId)) {
                    return res.status(400).json({ message: 'ID kelas tidak valid.' });
                }
                const classExists = await Class.findById(rawClassId);
                if (!classExists) {
                    return res.status(404).json({ message: 'Kelas yang dipilih tidak ditemukan.' });
                }
                if (nextActive) {
                    const existingAssigned = await User.findOne({
                        role: nextRole,
                        class_id: rawClassId,
                        is_active: { $ne: false },
                        _id: { $ne: account._id }
                    });
                    if (existingAssigned) {
                        return res.status(400).json({
                            message: `Kelas "${classExists.name}" sudah memiliki ${formatRoleLabel(nextRole)} aktif (${existingAssigned.full_name || existingAssigned.username}).`
                        });
                    }
                }
                account.class_id = rawClassId;
            }
        } else if (nextActive && account.class_id) {
            // Jika role berubah atau akun diaktifkan kembali dengan class_id yang sudah ada, pastikan tidak bentrok
            const existingAssigned = await User.findOne({
                role: nextRole,
                class_id: account.class_id,
                is_active: { $ne: false },
                _id: { $ne: account._id }
            });
            if (existingAssigned) {
                return res.status(400).json({
                    message: `Kelas yang terhubung sudah memiliki ${formatRoleLabel(nextRole)} aktif lain (${existingAssigned.full_name || existingAssigned.username}).`
                });
            }
        }

        if (typeof req.body.password === 'string' && req.body.password.length > 0) {
            if (req.body.password.length < 6) {
                return res.status(400).json({ message: 'Password baru minimal harus 6 karakter.' });
            }
            account.password = req.body.password;
        }

        account.role = nextRole;
        account.is_active = nextActive;
        await account.save();

        const populated = await User.findById(account._id)
            .populate('class_id', 'name academic_year is_archived')
            .select('-password');

        res.status(200).json({
            message: 'Akun staff berhasil diperbarui.',
            data: populated
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PATCH: Aktifkan / Nonaktifkan akun staff
router.patch('/staff/:id/status', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun staff tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Status akun SUPERADMIN tidak dapat diubah.' });
        }
        if (!ALLOWED_STAFF_ROLES.includes(account.role)) {
            return res.status(403).json({ message: 'Endpoint ini hanya untuk akun Staff.' });
        }

        const nextStatus = typeof req.body.is_active === 'boolean'
            ? req.body.is_active
            : account.is_active === false;

        // Cegah konflik One-to-One jika mengaktifkan kembali wali_kelas / sekretaris pada kelas yang sudah terisi
        if (nextStatus && (account.role === 'wali_kelas' || account.role === 'sekretaris') && account.class_id) {
            const existingAssigned = await User.findOne({
                role: account.role,
                class_id: account.class_id,
                is_active: { $ne: false },
                _id: { $ne: account._id }
            });
            if (existingAssigned) {
                return res.status(400).json({
                    message: `Tidak dapat mengaktifkan akun: kelas tersebut sudah dipegang oleh ${formatRoleLabel(account.role)} aktif (${existingAssigned.full_name || existingAssigned.username}). Ubah kelas terlebih dahulu.`
                });
            }
        }

        account.is_active = nextStatus;
        await account.save();

        const populated = await User.findById(account._id)
            .populate('class_id', 'name academic_year is_archived')
            .select('-password');

        res.status(200).json({
            message: nextStatus
                ? `Akun ${formatRoleLabel(account.role)} berhasil diaktifkan.`
                : `Akun ${formatRoleLabel(account.role)} berhasil dinonaktifkan.`,
            data: populated
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// DELETE: Hapus akun staff permanen (dikunci agar tidak bisa menghapus SUPERADMIN)
router.delete('/staff/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun staff tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Akun SUPERADMIN tidak dapat dihapus.' });
        }
        if (!ALLOWED_STAFF_ROLES.includes(account.role)) {
            return res.status(403).json({ message: 'Endpoint ini hanya dapat menghapus akun Staff.' });
        }

        await User.findByIdAndDelete(account._id);
        res.status(200).json({ message: `Akun ${formatRoleLabel(account.role)} berhasil dihapus.` });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============================================================================
// KOMPATIBILITAS ENDPOINT LAMA (/bk-accounts)
// ============================================================================
router.get('/bk-accounts', async (req, res) => {
    try {
        const bkAccounts = await User.find({ role: 'guru_bk' })
            .select('-password')
            .sort({ createdAt: -1 });
        res.status(200).json(bkAccounts);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============================================================================
// CRUD DATA KELAS (Lihat, Buka Kelas Baru, Edit, Arsipkan/Aktifkan, Hapus)
// ============================================================================

// GET: Daftar semua data kelas (aktif & arsip) beserta jumlah siswa & staf
router.get('/classes', async (req, res) => {
    try {
        const [classes, studentCounts, staffCounts] = await Promise.all([
            Class.find().sort({ is_archived: 1, name: 1 }).lean(),
            Student.aggregate([
                { $match: { class_id: { $ne: null } } },
                { $group: { _id: '$class_id', count: { $sum: 1 } } }
            ]),
            User.aggregate([
                { $match: { class_id: { $ne: null }, role: { $in: ['wali_kelas', 'sekretaris'] }, is_active: { $ne: false } } },
                { $group: { _id: '$class_id', count: { $sum: 1 } } }
            ])
        ]);

        const studentMap = new Map(studentCounts.map((s) => [String(s._id), s.count]));
        const staffMap = new Map(staffCounts.map((s) => [String(s._id), s.count]));

        const result = classes.map((cls) => ({
            ...cls,
            is_archived: Boolean(cls.is_archived),
            academic_year: cls.academic_year || '',
            student_count: studentMap.get(String(cls._id)) || 0,
            staff_count: staffMap.get(String(cls._id)) || 0
        }));

        res.status(200).json(result);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST: Buka kelas baru
router.post('/classes', async (req, res) => {
    try {
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
        const academicYear = typeof req.body.academic_year === 'string' ? req.body.academic_year.trim() : '';

        if (!name) {
            return res.status(400).json({ message: 'Nama kelas wajib diisi.' });
        }

        const existing = await Class.findOne({ name });
        if (existing) {
            return res.status(400).json({ message: `Kelas "${name}" sudah terdaftar.` });
        }

        const newClass = new Class({
            name,
            academic_year: academicYear,
            is_archived: false
        });
        await newClass.save();

        res.status(201).json({
            message: 'Kelas baru berhasil dibuka.',
            data: newClass
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT: Edit data kelas
router.put('/classes/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID kelas tidak valid.' });
        }

        const classDoc = await Class.findById(req.params.id);
        if (!classDoc) {
            return res.status(404).json({ message: 'Kelas tidak ditemukan.' });
        }

        if (typeof req.body.name === 'string') {
            const nextName = req.body.name.trim();
            if (!nextName) {
                return res.status(400).json({ message: 'Nama kelas tidak boleh kosong.' });
            }
            if (nextName !== classDoc.name) {
                const duplicate = await Class.findOne({ name: nextName, _id: { $ne: classDoc._id } });
                if (duplicate) {
                    return res.status(400).json({ message: `Kelas "${nextName}" sudah terdaftar.` });
                }
                classDoc.name = nextName;
            }
        }

        if (typeof req.body.academic_year === 'string') {
            classDoc.academic_year = req.body.academic_year.trim();
        }

        if (typeof req.body.is_archived === 'boolean') {
            classDoc.is_archived = req.body.is_archived;
        }

        await classDoc.save();

        res.status(200).json({
            message: 'Data kelas berhasil diperbarui.',
            data: classDoc
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PATCH: Arsipkan atau aktifkan kembali kelas
router.patch('/classes/:id/archive', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID kelas tidak valid.' });
        }

        const classDoc = await Class.findById(req.params.id);
        if (!classDoc) {
            return res.status(404).json({ message: 'Kelas tidak ditemukan.' });
        }

        const nextArchived = typeof req.body.is_archived === 'boolean'
            ? req.body.is_archived
            : !classDoc.is_archived;

        classDoc.is_archived = nextArchived;
        await classDoc.save();

        res.status(200).json({
            message: nextArchived ? 'Kelas berhasil diarsipkan.' : 'Kelas berhasil diaktifkan kembali.',
            data: classDoc
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// DELETE: Hapus kelas secara permanen (diblokir jika masih memiliki siswa aktif)
router.delete('/classes/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID kelas tidak valid.' });
        }

        const classDoc = await Class.findById(req.params.id);
        if (!classDoc) {
            return res.status(404).json({ message: 'Kelas tidak ditemukan.' });
        }

        const studentCount = await Student.countDocuments({ class_id: classDoc._id });
        if (studentCount > 0) {
            return res.status(400).json({
                message: `Kelas masih memiliki ${studentCount} siswa terdaftar. Gunakan fitur Arsipkan atau pindahkan siswa terlebih dahulu.`
            });
        }

        await Promise.all([
            Schedule.deleteMany({ class_id: classDoc._id }),
            User.updateMany({ class_id: classDoc._id }, { $set: { class_id: null } })
        ]);

        await Class.findByIdAndDelete(classDoc._id);
        res.status(200).json({ message: 'Kelas berhasil dihapus.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============================================================================
// KELOLA AKUN WALI MURID (ORANG TUA) & PENUGASAN SISWA
// Hanya membaca identitas master siswa (_id, nis, name, class_id), tanpa data poin/pelanggaran/KNN
// ============================================================================

// GET: Daftar pilihan siswa minimal untuk assign ke akun wali murid
router.get('/students-options', async (req, res) => {
    try {
        const [students, assignedParents] = await Promise.all([
            Student.find()
                .select('nis name class_id')
                .populate('class_id', 'name')
                .sort({ name: 1 })
                .lean(),
            User.find({ role: 'orang_tua', student_id: { $exists: true, $ne: [] } })
                .select('_id username full_name student_id')
                .lean()
        ]);

        const assignedMap = new Map();
        for (const parent of assignedParents) {
            const list = Array.isArray(parent.student_id) ? parent.student_id : [];
            for (const sid of list) {
                assignedMap.set(String(sid), {
                    parent_id: String(parent._id),
                    parent_name: parent.full_name || parent.username
                });
            }
        }

        const result = students.map((s) => {
            const linked = assignedMap.get(String(s._id)) || null;
            return {
                _id: s._id,
                nis: s.nis,
                name: s.name,
                class_name: s.class_id?.name || 'Belum Ada Kelas',
                assigned_parent_id: linked?.parent_id || null,
                assigned_parent_name: linked?.parent_name || null
            };
        });

        res.status(200).json(result);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET: Daftar semua akun wali murid beserta daftar siswa yang ter-assign
router.get('/parents', async (req, res) => {
    try {
        const parents = await User.find({ role: 'orang_tua' })
            .populate({
                path: 'student_id',
                select: 'nis name class_id',
                populate: { path: 'class_id', select: 'name' }
            })
            .select('-password')
            .sort({ createdAt: -1 });

        res.status(200).json(parents);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// PUT: Edit data akun wali murid dan/atau ubah daftar siswa yang ter-assign
router.put('/parents/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun wali murid tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun wali murid tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Akun SUPERADMIN tidak dapat diubah melalui endpoint ini.' });
        }
        if (account.role !== 'orang_tua') {
            return res.status(403).json({ message: 'Endpoint ini khusus untuk mengelola akun Wali Murid.' });
        }

        // Update username (opsional)
        if (typeof req.body.username === 'string') {
            const nextUsername = req.body.username.trim();
            if (!nextUsername) {
                return res.status(400).json({ message: 'Username tidak boleh kosong.' });
            }
            if (nextUsername !== account.username) {
                const conflict = await User.findOne({ username: nextUsername, _id: { $ne: account._id } });
                if (conflict) {
                    return res.status(400).json({ message: 'Username sudah digunakan oleh akun lain.' });
                }
                account.username = nextUsername;
            }
        }

        if (typeof req.body.full_name === 'string') {
            account.full_name = req.body.full_name.trim();
        }

        if (typeof req.body.phone === 'string') {
            account.phone = req.body.phone.trim();
        }

        if (typeof req.body.is_active === 'boolean') {
            account.is_active = req.body.is_active;
        }

        // Reset password opsional
        if (typeof req.body.password === 'string' && req.body.password.length > 0) {
            if (req.body.password.length < 6) {
                return res.status(400).json({ message: 'Password baru minimal harus 6 karakter.' });
            }
            account.password = req.body.password;
        }

        // Update daftar siswa yang ter-assign (mendukung array ObjectId atau NIS)
        if (Object.prototype.hasOwnProperty.call(req.body, 'student_id')) {
            const rawList = Array.isArray(req.body.student_id)
                ? req.body.student_id
                : (req.body.student_id ? [req.body.student_id] : []);

            const cleanedItems = [...new Set(rawList.map((v) => String(v).trim()).filter(Boolean))];

            if (cleanedItems.length === 0) {
                account.student_id = [];
            } else {
                const objectIds = cleanedItems.filter((item) => mongoose.Types.ObjectId.isValid(item));
                const nisItems = cleanedItems.filter((item) => !mongoose.Types.ObjectId.isValid(item));

                const studentQueries = [];
                if (objectIds.length > 0) studentQueries.push({ _id: { $in: objectIds } });
                if (nisItems.length > 0) studentQueries.push({ nis: { $in: nisItems } });

                const foundStudents = await Student.find(
                    studentQueries.length === 1 ? studentQueries[0] : { $or: studentQueries }
                ).select('_id nis name');

                if (foundStudents.length !== cleanedItems.length) {
                    return res.status(400).json({
                        message: 'Sebagian data siswa yang dipilih tidak ditemukan di database.'
                    });
                }

                const targetStudentIds = foundStudents.map((s) => s._id);

                // Pastikan siswa belum terhubung ke akun wali murid lain
                const conflictingParent = await User.findOne({
                    role: 'orang_tua',
                    _id: { $ne: account._id },
                    student_id: { $in: targetStudentIds }
                }).populate('student_id', 'name nis');

                if (conflictingParent) {
                    const targetSet = new Set(targetStudentIds.map((id) => String(id)));
                    const clashStudent = (conflictingParent.student_id || []).find((s) =>
                        targetSet.has(String(s._id))
                    );
                    const studentLabel = clashStudent ? `${clashStudent.name} (${clashStudent.nis})` : 'Salah satu siswa';
                    return res.status(400).json({
                        message: `${studentLabel} sudah terhubung ke akun wali murid lain (${conflictingParent.full_name || conflictingParent.username}).`
                    });
                }

                account.student_id = targetStudentIds;
            }
        }

        // Pastikan role tetap terkunci di orang_tua
        account.role = 'orang_tua';
        await account.save();

        const populated = await User.findById(account._id)
            .populate({
                path: 'student_id',
                select: 'nis name class_id',
                populate: { path: 'class_id', select: 'name' }
            })
            .select('-password');

        res.status(200).json({
            message: 'Data akun wali murid berhasil diperbarui.',
            data: populated
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PATCH: Aktifkan / Nonaktifkan akun wali murid
router.patch('/parents/:id/status', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun wali murid tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun wali murid tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Status akun SUPERADMIN tidak dapat diubah.' });
        }
        if (account.role !== 'orang_tua') {
            return res.status(403).json({ message: 'Endpoint ini khusus untuk akun Wali Murid.' });
        }

        const nextStatus = typeof req.body.is_active === 'boolean'
            ? req.body.is_active
            : account.is_active === false;

        account.is_active = nextStatus;
        await account.save();

        res.status(200).json({
            message: nextStatus
                ? 'Akun wali murid berhasil diaktifkan.'
                : 'Akun wali murid berhasil dinonaktifkan.',
            data: {
                _id: account._id,
                username: account.username,
                full_name: account.full_name,
                is_active: account.is_active
            }
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// DELETE: Hapus akun wali murid
router.delete('/parents/:id', async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({ message: 'ID akun wali murid tidak valid.' });
        }

        const account = await User.findById(req.params.id);
        if (!account) {
            return res.status(404).json({ message: 'Akun wali murid tidak ditemukan.' });
        }

        if (account.role === 'superadmin') {
            return res.status(403).json({ message: 'Akun SUPERADMIN tidak dapat dihapus.' });
        }
        if (account.role !== 'orang_tua') {
            return res.status(403).json({ message: 'Endpoint ini hanya dapat menghapus akun Wali Murid.' });
        }

        await User.findByIdAndDelete(account._id);
        res.status(200).json({ message: 'Akun wali murid berhasil dihapus.' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
