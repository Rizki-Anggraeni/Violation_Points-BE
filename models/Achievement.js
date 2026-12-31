const mongoose = require('mongoose');

const achievementSchema = new mongoose.Schema({
  achievement_name: {
    type: String,
    required: true,
    trim: true
  },
  points_reduction: {
    type: Number,
    required: true,
    min: 1
  },
  category: {
    type: String,
    enum: ['Akademik', 'Organisasi', 'Lomba', 'Lainnya'],
    default: 'Lainnya'
  }
}, {
  timestamps: true
});

module.exports = mongoose.model('Achievement', achievementSchema);
