const assert = require('node:assert/strict');
const test = require('node:test');

const Attendance = require('../src/models/attendance');
const Decision = require('../src/models/decision');
const Dependency = require('../src/models/dependency');
const Meeting = require('../src/models/meeting');
const Project = require('../src/models/project');
const ProjectState = require('../src/models/projectState');
const Task = require('../src/models/task');
const User = require('../src/models/user');

const objectId = () => new User()._id;

test('all project data models expose timestamp fields', () => {
  for (const Model of [User, Project, Meeting, Attendance, Task, Decision, Dependency, ProjectState]) {
    assert.ok(Model.schema.path('createdAt'));
    assert.ok(Model.schema.path('updatedAt'));
  }
});

test('user normalizes email and records project membership', async () => {
  const project = objectId();
  const user = new User({ name: 'Ada Lovelace', email: 'ADA@EXAMPLE.COM', projects: [project] });

  await user.validate();
  assert.equal(user.email, 'ada@example.com');
  assert.deepEqual(user.projects, [project]);
});

test('meeting references its project and participant lists', async () => {
  const project = objectId();
  const participant = objectId();
  const meeting = new Meeting({
    project,
    title: 'Sprint planning',
    expectedParticipants: [participant],
    attendees: [participant],
  });

  await meeting.validate();
  assert.equal(meeting.project.toString(), project.toString());
  assert.equal(meeting.attendees[0].toString(), participant.toString());
});

test('task validates supported status and keeps meeting references', async () => {
  const task = new Task({
    project: objectId(),
    title: 'Prepare release notes',
    status: 'in_progress',
    createdFromMeeting: objectId(),
    lastUpdatedFromMeeting: objectId(),
  });

  await task.validate();
  assert.equal(task.status, 'in_progress');

  await assert.rejects(new Task({ project: objectId(), title: 'Bad status', status: 'unknown' }).validate());
});

test('attendance, decisions, and project state require their parent references', async () => {
  await assert.rejects(new Attendance({ status: 'present' }).validate());
  await assert.rejects(new Decision({ summary: 'Ship on Friday' }).validate());
  await assert.rejects(new ProjectState({ summary: 'On track' }).validate());
});

test('dependency rejects a task depending on itself', async () => {
  const task = objectId();

  await assert.rejects(new Dependency({ blockedTask: task, blockingTask: task }).validate(), {
    message: 'A task cannot depend on itself.',
  });
});
