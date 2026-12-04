const mongoose = require('mongoose');

const decisionSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    meeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting', required: true },
    summary: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Decision', decisionSchema);
