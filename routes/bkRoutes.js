const express = require('express');
const router = express.Router();
const Student = require('../models/Student');
const Attendance = require('../models/Attendance');
const Violation = require('../models/Violation');
const authMiddleware = require('../models/authMiddleware');
const { classifyStudent, TRAINING_DATA, FEATURE_BOUNDS } = require('../utils/knn');

// Proteksi Autentikasi untuk semua endpoint BK
router.use(authMiddleware);

// Middleware otorisasi khusus untuk Guru BK dan Admin
const bkGuard = (req, res, next) => {
    const allowedRoles = ['admin', 'guru_bk', 'bk'];
    if (!req.user || !allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ 
            message: 'Akses ditolak. Fitur analisis KNN ini khusus untuk Guru BK dan Admin.' 
        });
    }
    next();
};
router.use(bkGuard);

/**
 * GET /api/bk/student-risk
 * Mengambil seluruh data siswa beserta klasifikasi tingkat kerawanannya via KNN
 */
router.get('/student-risk', async (req, res) => {
    try {
        const kParam = parseInt(req.query.k, 10) || 5;

        // Ambil data siswa dengan relasi kelas
        const [students, attendances, violations] = await Promise.all([
            Student.find().populate('class_id', 'name').sort({ total_points: -1 }),
            Attendance.find().select('student_id status date'),
            Violation.find().populate('rule_id', 'violation_name points category').select('student_id rule_id description date')
        ]);

        // Buat lookup map untuk efisiensi O(N)
        const attendanceMap = {};
        attendances.forEach(att => {
            const sId = att.student_id ? att.student_id.toString() : null;
            if (!sId) return;
            if (!attendanceMap[sId]) {
                attendanceMap[sId] = { alpa: 0, late: 0, izin: 0, sakit: 0, hadir: 0 };
            }
            if (att.status === 'Alpa') attendanceMap[sId].alpa += 1;
            else if (att.status === 'Terlambat') attendanceMap[sId].late += 1;
            else if (att.status === 'Izin') attendanceMap[sId].izin += 1;
            else if (att.status === 'Sakit') attendanceMap[sId].sakit += 1;
            else if (att.status === 'Hadir') attendanceMap[sId].hadir += 1;
        });

        const violationMap = {};
        violations.forEach(vio => {
            const sId = vio.student_id ? vio.student_id.toString() : null;
            if (!sId) return;
            if (!violationMap[sId]) {
                violationMap[sId] = { count: 0, lateViolations: 0, violations: [] };
            }
            violationMap[sId].count += 1;
            violationMap[sId].violations.push(vio);

            const ruleName = vio.rule_id?.violation_name?.toLowerCase() || '';
            const desc = vio.description?.toLowerCase() || '';
            if (ruleName.includes('terlambat') || desc.includes('terlambat')) {
                violationMap[sId].lateViolations += 1;
            }
        });

        let totalRawan = 0;
        let totalWaspada = 0;
        let totalAman = 0;

        const results = students.map(student => {
            const sId = student._id.toString();
            const attData = attendanceMap[sId] || { alpa: 0, late: 0, izin: 0, sakit: 0, hadir: 0 };
            const vioData = violationMap[sId] || { count: 0, lateViolations: 0, violations: [] };

            const points = student.total_points || 0;
            const alpa = attData.alpa || 0;
            // Total keterlambatan: gabungan dari presensi status Terlambat + pelanggaran kategori Terlambat
            const late = (attData.late || 0) + (vioData.lateViolations || 0);

            // Jalankan algoritma KNN
            const knnResult = classifyStudent({ points, alpa, late }, kParam);

            if (knnResult.label === 'Rawan') totalRawan++;
            else if (knnResult.label === 'Waspada') totalWaspada++;
            else totalAman++;

            return {
                student: {
                    _id: student._id,
                    nis: student.nis,
                    name: student.name,
                    class_id: student.class_id?._id || student.class_id,
                    class_name: student.class_id?.name || 'Belum Ada Kelas',
                    total_points: points,
                    parrent_phone: student.parrent_phone || ''
                },
                metrics: {
                    points,
                    alpa,
                    late,
                    total_violations: vioData.count
                },
                classification: knnResult
            };
        });

        // Urutkan prioritas: Rawan dulu, lalu Waspada, lalu Aman (berdasarkan skor poin tertinggi)
        const priorityOrder = { Rawan: 1, Waspada: 2, Aman: 3 };
        results.sort((a, b) => {
            const prioDiff = priorityOrder[a.classification.label] - priorityOrder[b.classification.label];
            if (prioDiff !== 0) return prioDiff;
            return b.metrics.points - a.metrics.points;
        });

        const totalStudents = students.length;
        const stats = {
            total_students: totalStudents,
            total_rawan: totalRawan,
            total_waspada: totalWaspada,
            total_aman: totalAman,
            percentage_rawan: totalStudents > 0 ? Number(((totalRawan / totalStudents) * 100).toFixed(1)) : 0,
            percentage_waspada: totalStudents > 0 ? Number(((totalWaspada / totalStudents) * 100).toFixed(1)) : 0,
            percentage_aman: totalStudents > 0 ? Number(((totalAman / totalStudents) * 100).toFixed(1)) : 0,
            k_used: kParam
        };

        res.status(200).json({
            success: true,
            stats,
            training_sample_count: TRAINING_DATA.length,
            feature_bounds: FEATURE_BOUNDS,
            data: results
        });
    } catch (error) {
        console.error('Error in /api/bk/student-risk:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

/**
 * GET /api/bk/student-risk/:id
 * Mengambil detail analisis KNN untuk satu siswa spesifik
 */
router.get('/student-risk/:id', async (req, res) => {
    try {
        const student = await Student.findById(req.params.id).populate('class_id', 'name');
        if (!student) {
            return res.status(404).json({ success: false, message: 'Data siswa tidak ditemukan' });
        }

        const sId = student._id.toString();
        const [attendances, violations] = await Promise.all([
            Attendance.find({ student_id: student._id }).populate('schedule_id', 'subject day'),
            Violation.find({ student_id: student._id }).populate('rule_id', 'violation_name points category')
        ]);

        let alpaCount = 0;
        let lateAttendanceCount = 0;
        attendances.forEach(a => {
            if (a.status === 'Alpa') alpaCount++;
            if (a.status === 'Terlambat') lateAttendanceCount++;
        });

        let lateViolationCount = 0;
        violations.forEach(v => {
            const ruleName = v.rule_id?.violation_name?.toLowerCase() || '';
            const desc = v.description?.toLowerCase() || '';
            if (ruleName.includes('terlambat') || desc.includes('terlambat')) {
                lateViolationCount++;
            }
        });

        const points = student.total_points || 0;
        const alpa = alpaCount;
        const late = lateAttendanceCount + lateViolationCount;

        const kParam = parseInt(req.query.k, 10) || 5;
        const knnResult = classifyStudent({ points, alpa, late }, kParam);

        res.status(200).json({
            success: true,
            student: {
                _id: student._id,
                nis: student.nis,
                name: student.name,
                class_name: student.class_id?.name || 'Belum Ada Kelas',
                total_points: points,
                parrent_phone: student.parrent_phone || ''
            },
            metrics: {
                points,
                alpa,
                late,
                total_violations: violations.length,
                total_attendance_logs: attendances.length
            },
            classification: knnResult,
            recent_violations: violations.slice(-5).reverse(),
            recent_attendances: attendances.slice(-5).reverse()
        });
    } catch (error) {
        console.error('Error in /api/bk/student-risk/:id:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;

