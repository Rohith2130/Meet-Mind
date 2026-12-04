const mongoose = require('mongoose');

const taskSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    assigneeName: { type: String, trim: true },
    deadline: { type: Date },
    deadlineSourceText: { type: String, trim: true },
    status: {
      type: String,
      enum: ['todo', 'in_progress', 'done', 'blocked'],
      default: 'todo',
    },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    jiraIssueKey: { type: String, trim: true },
    createdFromMeeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting' },
    lastUpdatedFromMeeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Task', taskSchema);
