const mongoose = require('mongoose');

const scheduleSchema = new mongoose.Schema({
  class_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    required: true
  },
  subject: {
    type: String,
    required: true
  },
  teacher: {
    type: String,
    required: true
  },
  day: {
    type: String,
    enum: ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'],
    required: true
  },
  start_time: {
    type: String, // Format HH:mm
    required: true
  },
  end_time: {
    type: String, // Format HH:mm
    required: true
  }
}, { timestamps: true });

module.exports = mongoose.model('Schedule', scheduleSchema);