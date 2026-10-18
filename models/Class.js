const mongoose = require('mongoose');

const classSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true
  },
  // Anda bisa menambahkan field lain di sini di masa depan, misal: homeroom_teacher_id
}, { timestamps: true });

module.exports = mongoose.model('Class', classSchema);