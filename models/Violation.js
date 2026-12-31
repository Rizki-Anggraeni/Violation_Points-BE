const mongoose = require('mongoose');

const violationSchema = new mongoose.Schema({
  student_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Student',
    required: true
  },
  record_type: {
    type: String,
    enum: ['violation', 'achievement'],
    default: 'violation'
  },
  rule_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ViolationRule',
    default: null
  },
  achievement_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Achievement',
    default: null
  },
  date: {
    type: Date,
    default: Date.now
  },
  description: {
    type: String
  },
  reported_by: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true
});

violationSchema.pre('validate', function () {
  if (!this.rule_id && !this.achievement_id) {
    throw new Error('Harus memilih aturan pelanggaran atau prestasi.');
  }
});

module.exports = mongoose.model('Violation', violationSchema);