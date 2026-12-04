const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    meeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['present', 'absent', 'late'], required: true },
  },
  { timestamps: true },
);

attendanceSchema.index({ meeting: 1, user: 1 }, { unique: true });

module.exports = mongoose.model('Attendance', attendanceSchema);
