const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');
const { analyzeDependencies } = require('../src/services/dependencyIntelligenceService');

test('direct dependency: incomplete prerequisite marks task as blocked', () => {
  const tasks = [
    { title: 'T101 Authentication', status: 'in_progress', assignee: 'Rahul' },
    { title: 'T102 Frontend Integration', status: 'todo', assignee: 'Priya' },
  ];
  const dependencies = [{ blocked_task: 'T102 Frontend Integration', blocking_task: 'T101 Authentication' }];

  const result = analyzeDependencies(tasks, dependencies);

  assert.equal(result.blockedTasks.length, 1);
  const blocked = result.blockedTasks[0];
  assert.equal(blocked.title, 'T102 Frontend Integration');
  assert.equal(blocked.blockingPrerequisites[0].title, 'T101 Authentication');
  assert.equal(result.unblockedTasks.length, 0);
});

test('chained dependency: identifies direct and indirect reachability and causal chain', () => {
  const tasks = [
    { title: 'T101 Authentication', status: 'delayed', assignee: 'Rahul' },
    { title: 'T102 Frontend Integration', status: 'blocked', assignee: 'Priya' },
    { title: 'T103 Testing', status: 'todo', assignee: 'Omar' },
  ];
  const dependencies = [
    { blocked_task: 'T102 Frontend Integration', blocking_task: 'T101 Authentication' },
    { blocked_task: 'T103 Testing', blocking_task: 'T102 Frontend Integration' },
  ];

  const result = analyzeDependencies(tasks, dependencies);

  // Both T102 and T103 are affected by T101
  assert.equal(result.affectedTasks.length, 2);

  const direct = result.affectedTasks.find((t) => t.title === 'T102 Frontend Integration');
  assert.ok(direct);
  assert.equal(direct.impactType, 'direct');
  assert.equal(direct.depth, 1);
  assert.deepEqual(direct.causalPath, ['T101 Authentication', 'T102 Frontend Integration']);

  const indirect = result.affectedTasks.find((t) => t.title === 'T103 Testing');
  assert.ok(indirect);
  assert.equal(indirect.impactType, 'indirect');
  assert.equal(indirect.depth, 2);
  assert.deepEqual(indirect.causalPath, ['T101 Authentication', 'T102 Frontend Integration', 'T103 Testing']);

  // Verify dependency chains
  assert.ok(result.dependencyChains.some((chain) => chain.length === 3));
});

test('completed dependency: when prerequisite completes, task transitions to unblocked', () => {
  const tasks = [
    { title: 'T101 Authentication', status: 'done', assignee: 'Rahul' },
    { title: 'T102 Frontend Integration', status: 'blocked', assignee: 'Priya' },
  ];
  const dependencies = [{ blocked_task: 'T102 Frontend Integration', blocking_task: 'T101 Authentication' }];

  const result = analyzeDependencies(tasks, dependencies);

  assert.equal(result.blockedTasks.length, 0);
  assert.equal(result.unblockedTasks.length, 1);

  const unblocked = result.unblockedTasks[0];
  assert.equal(unblocked.title, 'T102 Frontend Integration');
  assert.equal(unblocked.recommendedStatus, 'ready_to_start');
  assert.deepEqual(unblocked.completedPrerequisites, ['T101 Authentication']);
});

test('delayed dependency: generates schedule risk and flags downstream blockers', () => {
  const tasks = [
    { title: 'T101 Authentication', status: 'delayed', assignee: 'Rahul' },
    { title: 'T102 Frontend Integration', status: 'blocked', assignee: 'Priya' },
  ];
  const dependencies = [{ blocked_task: 'T102 Frontend Integration', blocking_task: 'T101 Authentication' }];

  const result = analyzeDependencies(tasks, dependencies);

  assert.ok(result.risks.length > 0);
  const delayedRisk = result.risks.find((r) => r.type === 'delayed_blocker');
  assert.ok(delayedRisk);
  assert.equal(delayedRisk.blockingTask, 'T101 Authentication');
  assert.deepEqual(delayedRisk.affectedDependents, ['T102 Frontend Integration']);
});

test('multiple dependents: single delayed prerequisite affects all dependent tasks', () => {
  const tasks = [
    { title: 'T101 Authentication', status: 'delayed', assignee: 'Rahul' },
    { title: 'T102 Frontend Integration', status: 'blocked', assignee: 'Priya' },
    { title: 'T104 API Documentation', status: 'blocked', assignee: 'Elena' },
  ];
  const dependencies = [
    { blocked_task: 'T102 Frontend Integration', blocking_task: 'T101 Authentication' },
    { blocked_task: 'T104 API Documentation', blocking_task: 'T101 Authentication' },
  ];

  const result = analyzeDependencies(tasks, dependencies);

  assert.equal(result.blockedTasks.length, 2);
  assert.equal(result.affectedTasks.length, 2);

  const affectedTitles = result.affectedTasks.map((t) => t.title);
  assert.ok(affectedTitles.includes('T102 Frontend Integration'));
  assert.ok(affectedTitles.includes('T104 API Documentation'));

  // When T101 completes, both transition to unblocked
  tasks[0].status = 'done';
  const resolved = analyzeDependencies(tasks, dependencies);
  assert.equal(resolved.blockedTasks.length, 0);
  assert.equal(resolved.unblockedTasks.length, 2);
});

test('cycle detection: circular dependencies are safely flagged without infinite loops', () => {
  const tasks = [
    { title: 'Task A', status: 'todo' },
    { title: 'Task B', status: 'todo' },
  ];
  const dependencies = [
    { blocked_task: 'Task B', blocking_task: 'Task A' },
    { blocked_task: 'Task A', blocking_task: 'Task B' },
  ];

  const result = analyzeDependencies(tasks, dependencies);
  const cycleRisk = result.risks.find((r) => r.type === 'circular_dependency');
  assert.ok(cycleRisk);
  assert.equal(cycleRisk.severity, 'critical');
});

test('GET /api/projects/:projectId/intelligence endpoint returns 200', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/projects/project-meetmind-alpha/intelligence`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.projectId, 'project-meetmind-alpha');
    assert.ok(Array.isArray(body.blockedTasks));
    assert.ok(Array.isArray(body.unblockedTasks));
    assert.ok(Array.isArray(body.affectedTasks));
    assert.ok(Array.isArray(body.risks));
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
