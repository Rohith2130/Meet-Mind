const mongoose = require('mongoose');

const projectStateSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true, unique: true },
    summary: { type: String, default: '' },
    lastUpdatedFromMeeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('ProjectState', projectStateSchema);
