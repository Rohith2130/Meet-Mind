const assert = require('node:assert/strict');
const test = require('node:test');

const { saveMeetingContext } = require('../src/services/meetingContextService');

function createModels() {
  const tasks = new Map();
  const decisions = new Map();
  const dependencies = new Map();
  const projectStates = new Map();
  const users = new Map([['Rahul Mehta', { _id: 'user-rahul' }], ['Priya Nair', { _id: 'user-priya' }]]);

  function upsert(store, key, update) {
    const existing = store.get(key);
    const record = existing || { _id: `${store.size + 1}` };
    if (!existing) Object.assign(record, update.$setOnInsert);
    Object.assign(record, update.$set);
    store.set(key, record);
    return record;
  }

  return {
    stores: { tasks, decisions, dependencies, projectStates },
    User: { findOne: async ({ name }) => users.get(name) || null },
    Task: {
      findOne: async ({ project, title }) => tasks.get(`${project}:${title}`) || null,
      findOneAndUpdate: async (filter, update) => upsert(tasks, `${filter.project}:${filter.title}`, update),
    },
    Decision: {
      findOneAndUpdate: async (filter, update) => upsert(decisions, `${filter.project}:${filter.meeting}:${filter.summary}`, update),
    },
    Dependency: {
      findOneAndUpdate: async (filter, update) => upsert(dependencies, `${filter.blockedTask}:${filter.blockingTask}`, update),
    },
    ProjectState: {
      findOneAndUpdate: async (filter, update) => upsert(projectStates, filter.project, update),
    },
  };
}

function analysis(overrides = {}) {
  return {
    meeting_id: 'meeting-001',
    project_id: 'project-001',
    summary: 'Authentication work was planned.',
    tasks: [
      { title: 'Authentication implementation', description: 'Implement authentication.', assignee: 'Rahul Mehta', deadline: '2026-09-08', status: 'todo' },
      { title: 'Frontend integration', description: 'Integrate login screens.', assignee: 'Priya Nair', deadline: null, status: 'todo' },
    ],
    decisions: [{ summary: 'Release date confirmed for September 18.' }],
    dependencies: [{ blocked_task: 'Frontend integration', blocking_task: 'Authentication implementation' }],
    ...overrides,
  };
}

test('first processing saves tasks, decisions, dependencies, and project state', async () => {
  const models = createModels();

  const result = await saveMeetingContext(analysis(), models);

  assert.equal(result.tasks.length, 2);
  assert.equal(result.decisions.length, 1);
  assert.equal(result.dependencies.length, 1);
  assert.equal(models.stores.projectStates.size, 1);
  assert.equal(models.stores.tasks.get('project-001:Authentication implementation').assignee, 'user-rahul');
  assert.equal(models.stores.dependencies.size, 1);
});

test('repeated processing is idempotent', async () => {
  const models = createModels();
  const input = analysis();

  await saveMeetingContext(input, models);
  await saveMeetingContext(input, models);

  assert.equal(models.stores.tasks.size, 2);
  assert.equal(models.stores.decisions.size, 1);
  assert.equal(models.stores.dependencies.size, 1);
  assert.equal(models.stores.projectStates.size, 1);
});

test('a later meeting updates an existing task without replacing its source meeting', async () => {
  const models = createModels();
  await saveMeetingContext(analysis(), models);

  await saveMeetingContext(
    analysis({
      meeting_id: 'meeting-002',
      tasks: [{ title: 'Authentication implementation', description: 'Authentication is complete.', assignee: 'Rahul Mehta', deadline: '2026-09-11', status: 'done' }],
      decisions: [],
      dependencies: [],
    }),
    models,
  );

  const task = models.stores.tasks.get('project-001:Authentication implementation');
  assert.equal(models.stores.tasks.size, 2);
  assert.equal(task.createdFromMeeting, 'meeting-001');
  assert.equal(task.lastUpdatedFromMeeting, 'meeting-002');
  assert.equal(task.status, 'done');
  assert.equal(task.deadline.toISOString(), '2026-09-11T00:00:00.000Z');
});

test('decisions persist once per source meeting and project', async () => {
  const models = createModels();

  await saveMeetingContext(analysis(), models);
  await saveMeetingContext(analysis(), models);

  assert.equal(models.stores.decisions.size, 1);
  assert.equal(models.stores.decisions.values().next().value.meeting, 'meeting-001');
});

test('dependencies persist once and retain the source meeting', async () => {
  const models = createModels();

  await saveMeetingContext(analysis(), models);
  await saveMeetingContext(analysis({ meeting_id: 'meeting-002' }), models);

  const dependency = models.stores.dependencies.values().next().value;
  assert.equal(models.stores.dependencies.size, 1);
  assert.equal(dependency.sourceMeeting, 'meeting-002');
});
