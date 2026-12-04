const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');
const { getProjectState } = require('../src/services/projectStateService');

function createMockModels() {
  const tasks = [
    {
      _id: 'task-101',
      project: 'project-meetmind-alpha',
      title: 'Authentication implementation',
      description: 'Implement auth API.',
      assigneeName: 'Rahul Mehta',
      deadline: new Date('2026-09-08T00:00:00.000Z'),
      status: 'in_progress',
      createdFromMeeting: 'meeting-001',
      lastUpdatedFromMeeting: 'meeting-001',
    },
    {
      _id: 'task-102',
      project: 'project-meetmind-alpha',
      title: 'Frontend integration',
      description: 'Integrate login UI.',
      assigneeName: 'Priya Nair',
      deadline: null,
      status: 'blocked',
      createdFromMeeting: 'meeting-001',
      lastUpdatedFromMeeting: 'meeting-001',
    },
  ];

  const decisions = [
    {
      _id: 'dec-1',
      project: 'project-meetmind-alpha',
      meeting: 'meeting-001',
      summary: 'Release date confirmed for September 18.',
    },
  ];

  const dependencies = [
    {
      _id: 'dep-1',
      blockedTask: 'task-102',
      blockingTask: 'task-101',
      sourceMeeting: 'meeting-001',
    },
  ];

  const projectStates = [
    {
      _id: 'ps-1',
      project: 'project-meetmind-alpha',
      summary: 'Authentication delivery planning completed.',
      lastUpdatedFromMeeting: 'meeting-001',
    },
  ];

  const projects = [
    {
      _id: 'proj-1',
      key: 'project-meetmind-alpha',
      name: 'MeetMind Alpha',
    },
  ];

  return {
    Project: {
      findOne: async () => projects[0],
    },
    ProjectState: {
      findOne: async () => projectStates[0],
    },
    Task: {
      find: async () => tasks,
    },
    Decision: {
      find: async () => decisions,
    },
    Dependency: {
      find: async () => dependencies,
    },
  };
}

test('getProjectState retrieves tasks, assignees, dependencies, decisions, and state summary', async () => {
  const models = createMockModels();
  const state = await getProjectState('project-meetmind-alpha', models);

  assert.equal(state.projectId, 'project-meetmind-alpha');
  assert.equal(state.projectName, 'MeetMind Alpha');
  assert.equal(state.summary, 'Authentication delivery planning completed.');
  assert.equal(state.lastUpdatedFromMeeting, 'meeting-001');

  // Verify tasks
  assert.equal(state.activeTasks.length, 2);
  const authTask = state.activeTasks.find((t) => t.title === 'Authentication implementation');
  assert.ok(authTask);
  assert.equal(authTask.assignee, 'Rahul Mehta');
  assert.equal(authTask.status, 'in_progress');
  assert.equal(authTask.deadline, '2026-09-08T00:00:00.000Z');

  // Verify dependency attachment to Frontend integration
  const frontendTask = state.activeTasks.find((t) => t.title === 'Frontend integration');
  assert.ok(frontendTask);
  assert.equal(frontendTask.status, 'blocked');
  assert.deepEqual(frontendTask.dependsOn, ['Authentication implementation']);

  // Verify decisions
  assert.equal(state.decisions.length, 1);
  assert.equal(state.decisions[0].summary, 'Release date confirmed for September 18.');

  // Verify mapped dependencies
  assert.equal(state.dependencies.length, 1);
  assert.equal(state.dependencies[0].blocked_task, 'Frontend integration');
  assert.equal(state.dependencies[0].blocking_task, 'Authentication implementation');
});

test('getProjectState rejects empty projectId', async () => {
  await assert.rejects(getProjectState(''), {
    message: 'projectId is required to retrieve project state.',
  });
  await assert.rejects(getProjectState('   '), {
    message: 'projectId is required to retrieve project state.',
  });
});

test('GET /api/projects/:projectId/state returns 200 and project state', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/projects/project-meetmind-alpha/state`);
    assert.equal(response.status, 200);

    const body = await response.json();
    assert.equal(body.projectId, 'project-meetmind-alpha');
    assert.ok(Array.isArray(body.activeTasks));
    assert.ok(Array.isArray(body.decisions));
    assert.ok(Array.isArray(body.dependencies));
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
