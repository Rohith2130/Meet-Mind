const mongoose = require('mongoose');

const transcriptEntrySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    speaker: { type: String, required: true, trim: true },
    speakerEmail: { type: String, trim: true, lowercase: true },
    text: { type: String, required: true, trim: true },
    source: { type: String, enum: ['speech', 'chat', 'note'], default: 'chat' },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false },
);

const participantEventSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    role: { type: String, trim: true },
    joinedAt: { type: Date },
    leftAt: { type: Date },
    status: { type: String, enum: ['present', 'absent', 'invited'], default: 'invited' },
    isActive: { type: Boolean, default: false },
  },
  { _id: false },
);

const meetingSchema = new mongoose.Schema(
  {
    project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    title: { type: String, required: true, trim: true },
    scheduledAt: { type: Date },
    expectedParticipants: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    attendees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],

    // Client-based meeting room lifecycle & held-time metadata
    roomCode: { type: String, trim: true, uppercase: true, index: true },
    projectKey: { type: String, trim: true },
    companyName: { type: String, trim: true },
    status: { type: String, enum: ['scheduled', 'live', 'completed'], default: 'scheduled' },
    startedAt: { type: Date },
    endedAt: { type: Date },
    durationSeconds: { type: Number, default: 0 },
    host: {
      name: { type: String, trim: true },
      email: { type: String, trim: true, lowercase: true },
      role: { type: String, trim: true },
    },
    expectedAttendeeRoster: [
      {
        name: { type: String, trim: true },
        email: { type: String, trim: true, lowercase: true },
        role: { type: String, trim: true },
      },
    ],
    actualAttendeeRoster: [{ type: String, trim: true }],
    participantEvents: [participantEventSchema],
    transcriptEntries: [transcriptEntrySchema],
    transcriptText: { type: String, default: '' },
    intelligenceResult: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Meeting', meetingSchema);
