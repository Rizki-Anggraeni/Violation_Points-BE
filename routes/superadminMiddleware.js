const User = require('../models/User');

/**
 * Middleware proteksi khusus role SUPERADMIN.
 * Memverifikasi token JWT (via authMiddleware sebelumnya) dan memastikan
 * akun di database benar-benar memiliki role 'superadmin' serta aktif.
 */
const superadminMiddleware = async (req, res, next) => {
    try {
        if (!req.user || req.user.role !== 'superadmin') {
            return res.status(403).json({
                message: 'Akses ditolak. Endpoint ini khusus untuk role SUPERADMIN.'
            });
        }

        const dbUser = await User.findById(req.user.id || req.user._id).select('role is_active');
        if (!dbUser || dbUser.role !== 'superadmin' || dbUser.is_active === false) {
            return res.status(403).json({
                message: 'Akses ditolak. Akun SUPERADMIN tidak valid atau tidak aktif.'
            });
        }

        next();
    } catch (error) {
        return res.status(500).json({ message: 'Gagal memverifikasi otorisasi SUPERADMIN.' });
    }
};

module.exports = superadminMiddleware;
