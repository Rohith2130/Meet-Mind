const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');

test('POST /api/tasks/jira-mapping validates required fields', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    // Missing projectId
    const res1 = await fetch(`http://127.0.0.1:${port}/api/tasks/jira-mapping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mappings: [{ title: 'Auth', jiraIssueKey: 'SCRUM-1' }] }),
    });
    assert.equal(res1.status, 400);

    // Empty mappings
    const res2 = await fetch(`http://127.0.0.1:${port}/api/tasks/jira-mapping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'project-meetmind-alpha', mappings: [] }),
    });
    assert.equal(res2.status, 400);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('POST /api/tasks/jira-mapping returns 200 and updated response structure', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/tasks/jira-mapping`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: 'project-meetmind-alpha',
        mappings: [
          { title: 'Authentication implementation', jiraIssueKey: 'SCRUM-1' },
          { title: 'Frontend integration', jiraIssueKey: 'SCRUM-2' },
        ],
      }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.success, true);
    assert.equal(data.projectId, 'project-meetmind-alpha');
    assert.ok(typeof data.updatedCount === 'number');
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
