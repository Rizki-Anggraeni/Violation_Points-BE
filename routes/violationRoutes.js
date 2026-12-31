const express = require('express');
const router = express.Router();
const Violation = require('../models/Violation');
const ViolationRule = require('../models/ViolationRule');
const Achievement = require('../models/Achievement');
const Student = require('../models/Student');
const User = require('../models/User');
const authMiddleware = require('../models/authMiddleware');
const { getMessaging } = require('firebase-admin/messaging');

router.use(authMiddleware);

// Pemisahan hak akses: SUPERADMIN tidak memiliki akses ke endpoint operasional pelanggaran
router.use((req, res, next) => {
    if (req.user?.role === 'superadmin') {
        return res.status(403).json({
            message: 'Akses ditolak. SUPERADMIN tidak memiliki akses ke data operasional harian Guru BK.'
        });
    }
    next();
});

// Middleware proteksi khusus untuk wali kelas dan sekretaris
const classRestrictedGuard = (req, res, next) => {
    const { role } = req.user;
    const isReadRequest = req.method === 'GET';

    // Wali kelas dan sekretaris hanya bisa membaca data pelanggaran
    if ((role === 'wali_kelas' || role === 'sekretaris') && !isReadRequest) {
        return res.status(403).json({ message: 'Akses ditolak. Anda hanya diizinkan untuk melihat data.' });
    }
    next();
};
router.use(classRestrictedGuard);

// Helper: normalisasi dokumen Violation agar catatan Prestasi tetap kompatibel
// dengan konsumen lama (Web Parent Dashboard, Ekspor Laporan, & Aplikasi Mobile)
const formatViolationRecord = (doc) => {
    const obj = doc.toObject ? doc.toObject() : { ...doc };
    if (!obj.rule_id && obj.achievement_id) {
        const ach = obj.achievement_id;
        obj.record_type = 'achievement';
        obj.rule_id = {
            _id: ach._id,
            violation_name: ach.achievement_name,
            points: -Math.abs(Number(ach.points_reduction || 0)),
            category: 'Prestasi'
        };
    } else if (!obj.record_type) {
        obj.record_type = obj.rule_id && Number(obj.rule_id.points) < 0 ? 'achievement' : 'violation';
    }
    return obj;
};

// Helper: hitung delta poin dari sebuah dokumen Violation yang sudah ter-populate
const getRecordPointDelta = (record) => {
    if (record.achievement_id) {
        return -Math.abs(Number(record.achievement_id.points_reduction || 0));
    }
    if (record.rule_id) {
        return Number(record.rule_id.points || 0);
    }
    return 0;
};

// GET: Ambil semua riwayat pelanggaran & prestasi
router.get('/', async (req, res) => {
    try {
        let query = {};

        const dbUser = await User.findById(req.user.id || req.user._id);
        const userRole = dbUser ? dbUser.role : req.user.role;
        const studentId = dbUser ? dbUser.student_id : req.user.student_id;
        const classId = dbUser ? dbUser.class_id : req.user.class_id;

        if (userRole === 'orang_tua') {
            if (!studentId) {
                return res.status(200).json([]);
            }
            query.student_id = { $in: studentId };
        } else if (userRole === 'wali_kelas' || userRole === 'sekretaris') {
            if (!classId) {
                return res.status(200).json([]);
            }
            const studentsInClass = await Student.find({ class_id: classId }).select('_id');
            query.student_id = { $in: studentsInClass.map(s => s._id) };
        }

        const violations = await Violation.find(query)
            .populate('student_id', 'name nis')
            .populate('rule_id', 'violation_name points category')
            .populate('achievement_id', 'achievement_name points_reduction category')
            .populate('reported_by', 'username role');

        res.status(200).json(violations.map(formatViolationRecord));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET: Ambil riwayat berdasarkan ID
router.get('/:id', async (req, res) => {
    try {
        if (req.user.role === 'orang_tua') {
            const violation = await Violation.findOne({ _id: req.params.id, student_id: req.user.student_id })
                .populate('rule_id', 'violation_name points category')
                .populate('achievement_id', 'achievement_name points_reduction category');
            if (!violation) return res.status(404).json({ message: 'Riwayat pelanggaran tidak ditemukan atau bukan milik anak Anda' });
            return res.status(200).json(formatViolationRecord(violation));
        } else if (req.user.role === 'wali_kelas' || req.user.role === 'sekretaris') {
            const violation = await Violation.findById(req.params.id)
                .populate('student_id')
                .populate('rule_id', 'violation_name points category')
                .populate('achievement_id', 'achievement_name points_reduction category');
            if (!violation || violation.student_id.class_id.toString() !== req.user.class_id?.toString()) {
                return res.status(403).json({ message: 'Akses ditolak. Pelanggaran ini bukan dari kelas Anda.' });
            }
            return res.status(200).json(formatViolationRecord(violation));
        }
        const violation = await Violation.findById(req.params.id)
            .populate('rule_id', 'violation_name points category')
            .populate('achievement_id', 'achievement_name points_reduction category');
        if (!violation) return res.status(404).json({ message: 'Riwayat pelanggaran tidak ditemukan' });
        res.status(200).json(formatViolationRecord(violation));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST: Catat Pelanggaran (+poin) atau Prestasi (-poin)
router.post('/', async (req, res) => {
    try {
        const { student_id, rule_id, achievement_id, date, description } = req.body;

        const student = await Student.findById(student_id);
        if (!student) return res.status(404).json({ message: 'Data siswa tidak ditemukan' });

        let pointDelta = 0;
        let recordType = 'violation';
        let itemTitle = '';
        let resolvedRuleId = null;
        let resolvedAchievementId = null;

        if (achievement_id) {
            const achievement = await Achievement.findById(achievement_id);
            if (!achievement) return res.status(404).json({ message: 'Data prestasi tidak ditemukan' });
            pointDelta = -Math.abs(Number(achievement.points_reduction || 0));
            recordType = 'achievement';
            itemTitle = achievement.achievement_name;
            resolvedAchievementId = achievement._id;
        } else if (rule_id) {
            const rule = await ViolationRule.findById(rule_id);
            if (!rule) return res.status(404).json({ message: 'Aturan pelanggaran tidak ditemukan' });
            pointDelta = Number(rule.points || 0);
            recordType = pointDelta < 0 ? 'achievement' : 'violation';
            itemTitle = rule.violation_name;
            resolvedRuleId = rule._id;
        } else {
            return res.status(400).json({ message: 'Aturan pelanggaran atau prestasi wajib dipilih.' });
        }

        student.total_points = Math.max(0, student.total_points + pointDelta);
        await student.save();

        const violation = new Violation({
            student_id,
            record_type: recordType,
            rule_id: resolvedRuleId,
            achievement_id: resolvedAchievementId,
            date,
            description,
            reported_by: req.user.id
        });
        const savedViolation = await violation.save();

        // --- TRIGGER FCM NOTIFICATION ---
        try {
            const parentUser = await User.findOne({ student_id: student._id, role: 'orang_tua' });

            if (parentUser && parentUser.fcmToken) {
                const isAchievement = recordType === 'achievement';
                const notifTitle = isAchievement ? 'Catatan Prestasi Siswa' : 'Peringatan Pelanggaran Siswa';
                const notifBody = isAchievement
                    ? `${student.name} memperoleh pengurangan poin (${pointDelta}) dari prestasi: ${itemTitle}.`
                    : `${student.name} telah melakukan pelanggaran: ${itemTitle}.`;

                const message = {
                    notification: {
                        title: notifTitle,
                        body: notifBody
                    },
                    android: {
                        priority: 'high',
                        notification: {
                            channelId: 'high_importance_channel',
                            sound: 'default',
                            priority: 'high',
                        },
                    },
                    data: {
                        type: isAchievement ? 'achievement' : 'violation',
                        studentId: student._id.toString(),
                        title: notifTitle,
                        body: notifBody,
                    },
                    token: parentUser.fcmToken
                };

                await getMessaging().send(message);
                console.log('Notifikasi FCM berhasil dikirim ke:', parentUser.username);
            }
        } catch (fcmError) {
            console.error('Gagal mengirim notifikasi FCM:', fcmError);
        }

        res.status(201).json({
            message: recordType === 'achievement' ? 'Prestasi dicatat' : 'Pelanggaran dicatat',
            violation: savedViolation,
            total_points: student.total_points
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT: Update data riwayat (Dengan penyesuaian poin otomatis)
router.put('/:id', async (req, res) => {
    try {
        const oldViolation = await Violation.findById(req.params.id)
            .populate('rule_id')
            .populate('achievement_id');
        if (!oldViolation) return res.status(404).json({ message: 'Riwayat tidak ditemukan' });

        const { student_id, rule_id, achievement_id, date, description } = req.body;

        const oldPointDelta = getRecordPointDelta(oldViolation);
        const oldStudentId = oldViolation.student_id ? oldViolation.student_id.toString() : null;
        const newStudentId = student_id || oldStudentId;

        let newPointDelta = oldPointDelta;
        let newRecordType = oldViolation.record_type || (oldViolation.achievement_id ? 'achievement' : 'violation');
        let newRuleId = oldViolation.rule_id ? oldViolation.rule_id._id : null;
        let newAchievementId = oldViolation.achievement_id ? oldViolation.achievement_id._id : null;

        if (achievement_id) {
            const newAch = await Achievement.findById(achievement_id);
            if (!newAch) return res.status(404).json({ message: 'Data prestasi tidak ditemukan' });
            newPointDelta = -Math.abs(Number(newAch.points_reduction || 0));
            newRecordType = 'achievement';
            newAchievementId = newAch._id;
            newRuleId = null;
        } else if (rule_id) {
            const newRule = await ViolationRule.findById(rule_id);
            if (!newRule) return res.status(404).json({ message: 'Aturan pelanggaran tidak ditemukan' });
            newPointDelta = Number(newRule.points || 0);
            newRecordType = newPointDelta < 0 ? 'achievement' : 'violation';
            newRuleId = newRule._id;
            newAchievementId = null;
        }

        if (oldStudentId && oldStudentId !== newStudentId) {
            const oldStudent = await Student.findById(oldStudentId);
            if (oldStudent) {
                oldStudent.total_points = Math.max(0, oldStudent.total_points - oldPointDelta);
                await oldStudent.save();
            }
            if (newStudentId) {
                const newStudentObj = await Student.findById(newStudentId);
                if (newStudentObj) {
                    newStudentObj.total_points = Math.max(0, newStudentObj.total_points + newPointDelta);
                    await newStudentObj.save();
                }
            }
        } else if (oldStudentId === newStudentId && oldStudentId) {
            const diff = newPointDelta - oldPointDelta;
            if (diff !== 0) {
                const student = await Student.findById(oldStudentId);
                if (student) {
                    student.total_points = Math.max(0, student.total_points + diff);
                    await student.save();
                }
            }
        }

        const updatedViolation = await Violation.findByIdAndUpdate(
            req.params.id,
            {
                student_id: newStudentId,
                record_type: newRecordType,
                rule_id: newRuleId,
                achievement_id: newAchievementId,
                date,
                description
            },
            { new: true, runValidators: true }
        );
        res.status(200).json(updatedViolation);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE: Hapus riwayat & kembalikan poin siswa
router.delete('/:id', async (req, res) => {
    try {
        const violation = await Violation.findById(req.params.id)
            .populate('rule_id')
            .populate('achievement_id');
        if (!violation) return res.status(404).json({ message: 'Riwayat pelanggaran tidak ditemukan' });

        const pointDelta = getRecordPointDelta(violation);
        const studentId = violation.student_id ? violation.student_id.toString() : null;

        await Violation.findByIdAndDelete(req.params.id);

        if (studentId && pointDelta !== 0) {
            const student = await Student.findById(studentId);
            if (student) {
                student.total_points = Math.max(0, student.total_points - pointDelta);
                await student.save();
            }
        }

        res.status(200).json({ message: 'Riwayat berhasil dihapus' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
