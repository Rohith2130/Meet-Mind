const mongoose = require('mongoose');

const dependencySchema = new mongoose.Schema(
  {
    blockedTask: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
    blockingTask: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
    sourceMeeting: { type: mongoose.Schema.Types.ObjectId, ref: 'Meeting', required: true },
  },
  { timestamps: true },
);

dependencySchema.pre('validate', function preventSelfDependency(next) {
  if (this.blockedTask && this.blockingTask && this.blockedTask.equals(this.blockingTask)) {
    return next(new Error('A task cannot depend on itself.'));
  }

  return next();
});

dependencySchema.index({ blockedTask: 1, blockingTask: 1 }, { unique: true });

module.exports = mongoose.model('Dependency', dependencySchema);
