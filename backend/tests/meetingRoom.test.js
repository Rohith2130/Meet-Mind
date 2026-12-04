const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const express = require('express');
const { createMeetingRoomService } = require('../src/services/meetingRoomService');
const { createMeetingRoomControllers } = require('../src/controllers/meetingController');

const SAMPLE_EMPLOYEES = [
  { name: 'Akhil Sharma', email: 'akhil@acme.com', role: 'Lead Backend Engineer' },
  { name: 'Priya Reddy', email: 'priya@acme.com', role: 'Frontend Developer' },
  { name: 'Vikram Singh', email: 'vikram@acme.com', role: 'DevOps Engineer' },
];

test('meetingRoomService creates live meeting, tracks joins/leaves, transcript, held window, and auto-processes summary', async () => {
  let processedPayload = null;
  const service = createMeetingRoomService({
    persistToDisk: false,
    skipDb: true,
    processMeetingFn: async (payload) => {
      processedPayload = payload;
      return {
        meetingId: 'security-sync',
        meetingSummary: 'Discussed JWT rotation; Akhil absent.',
        tasks: [{ title: 'JWT rotation', assignee: 'Akhil Sharma', status: 'todo' }],
        decisions: ['Use RSA-256'],
        dependencies: [],
        risks: [],
        absentUsers: [{ name: 'Akhil Sharma', email: 'akhil@acme.com' }],
        emailDeliveries: [{ recipient: 'akhil@acme.com', status: 'sent' }],
      };
    },
  });

  const created = service.createMeetingSession({
    title: 'Security Architecture Sync',
    projectId: 'project-meetmind-security',
    company: { name: 'Acme Technologies' },
    employees: SAMPLE_EMPLOYEES,
    expectedAttendees: ['Akhil Sharma', 'Priya Reddy', 'Vikram Singh'],
    host: SAMPLE_EMPLOYEES[2],
    startImmediately: true,
  });

  assert.equal(created.status, 'live');
  assert.match(created.roomCode, /^MM-[A-Z0-9]{4}$/);
  assert.ok(created.startedAt);
  assert.equal(created.endedAt, null);
  assert.deepEqual(created.actualAttendees, ['Vikram Singh']);

  const joined = service.joinMeetingSession(created.roomCode, SAMPLE_EMPLOYEES[1]);
  assert.deepEqual(joined.actualAttendees, ['Vikram Singh', 'Priya Reddy']);
  assert.deepEqual(joined.absentAttendees, ['Akhil Sharma']);

  service.addTranscriptEntry(created.id, {
    speaker: 'Vikram Singh',
    text: 'Akhil Sharma will lead JWT rotation by Friday.',
    source: 'speech',
  });
  const withTranscript = service.addTranscriptEntry(created.roomCode, {
    speaker: 'Priya Reddy',
    text: 'Frontend auth is blocked until token refresh endpoints land.',
    source: 'chat',
  });

  assert.equal(withTranscript.transcriptEntries.length, 2);
  assert.match(withTranscript.transcriptText, /Vikram Singh: Akhil Sharma will lead JWT rotation/);

  const ended = await service.endMeetingSession(created.roomCode);
  assert.equal(ended.status, 'completed');
  assert.ok(ended.startedAt);
  assert.ok(ended.endedAt);
  assert.equal(typeof ended.durationSeconds, 'number');
  assert.deepEqual(ended.absentAttendees, ['Akhil Sharma']);
  assert.ok(ended.intelligenceResult);
  assert.equal(ended.intelligenceResult.meetingSummary, 'Discussed JWT rotation; Akhil absent.');
  assert.equal(processedPayload.meeting.expectedAttendees.length, 3);
  assert.deepEqual(processedPayload.meeting.actualAttendees, ['Vikram Singh', 'Priya Reddy']);

  const listed = service.listMeetings({ status: 'completed' });
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, created.id);
});

test('meetingRoomService supports scheduled meeting transitioning to live on join and preserves meeting if AI fails', async () => {
  const service = createMeetingRoomService({
    persistToDisk: false,
    skipDb: true,
    processMeetingFn: async () => {
      throw new Error('AI service offline');
    },
  });

  const scheduled = service.createMeetingSession({
    title: 'Scheduled Sprint Check-in',
    projectId: 'project-alpha',
    employees: SAMPLE_EMPLOYEES,
    expectedAttendees: ['Priya Reddy', 'Vikram Singh'],
    host: SAMPLE_EMPLOYEES[1],
    startImmediately: false,
  });

  assert.equal(scheduled.status, 'scheduled');
  assert.equal(scheduled.startedAt, null);
  assert.deepEqual(scheduled.actualAttendees, []);

  const joined = service.joinMeetingSession(scheduled.roomCode, SAMPLE_EMPLOYEES[1]);
  assert.equal(joined.status, 'live');
  assert.ok(joined.startedAt);
  assert.deepEqual(joined.actualAttendees, ['Priya Reddy']);

  service.leaveMeetingSession(scheduled.id, SAMPLE_EMPLOYEES[1]);
  service.addTranscriptEntry(scheduled.id, {
    speaker: 'Priya Reddy',
    text: 'Quick sync update complete.',
  });

  const ended = await service.endMeetingSession(scheduled.id);
  assert.equal(ended.status, 'completed');
  assert.ok(ended.endedAt);
  assert.equal(ended.processingError, 'AI service offline');
  assert.match(ended.transcriptText, /Quick sync update complete/);
});

test('HTTP meeting room endpoints create, join, record transcript, end, and list history', async () => {
  const service = createMeetingRoomService({
    persistToDisk: false,
    skipDb: true,
    processMeetingFn: async () => ({
      meetingId: 'http-room',
      meetingSummary: 'HTTP room summary',
      tasks: [],
      decisions: [],
      dependencies: [],
      risks: [],
    }),
  });
  const controllers = createMeetingRoomControllers(service);

  const testApp = express();
  testApp.use(express.json());
  testApp.get('/api/meetings', controllers.listMeetingsController);
  testApp.post('/api/meetings', controllers.createMeetingController);
  testApp.get('/api/meetings/:idOrCode', controllers.getMeetingController);
  testApp.post('/api/meetings/:idOrCode/join', controllers.joinMeetingController);
  testApp.post('/api/meetings/:idOrCode/transcript', controllers.addTranscriptController);
  testApp.post('/api/meetings/:idOrCode/end', controllers.endMeetingController);

  const server = http.createServer(testApp);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const createRes = await fetch(`${baseUrl}/api/meetings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'API Room Test',
        projectId: 'project-test',
        employees: SAMPLE_EMPLOYEES,
        expectedAttendees: ['Akhil Sharma', 'Priya Reddy'],
        host: SAMPLE_EMPLOYEES[1],
        startImmediately: true,
      }),
    });
    assert.equal(createRes.status, 201);
    const { meeting } = await createRes.json();
    assert.equal(meeting.status, 'live');

    const transcriptRes = await fetch(`${baseUrl}/api/meetings/${meeting.roomCode}/transcript`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker: 'Priya Reddy', text: 'API integration started.' }),
    });
    assert.equal(transcriptRes.status, 201);

    const endRes = await fetch(`${baseUrl}/api/meetings/${meeting.roomCode}/end`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(endRes.status, 200);
    const endData = await endRes.json();
    assert.equal(endData.meeting.status, 'completed');
    assert.equal(endData.meeting.intelligenceResult.meetingSummary, 'HTTP room summary');

    const listRes = await fetch(`${baseUrl}/api/meetings`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.meetings.length, 1);
    assert.equal(listData.meetings[0].roomCode, meeting.roomCode);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
