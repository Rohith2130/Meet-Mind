const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');
const { validateProcessRequest, processMeeting } = require('../src/services/meetingProcessingService');

const VALID_PAYLOAD = {
  company: {
    name: 'Acme Technologies',
  },
  employees: [
    {
      name: 'Rahul Sharma',
      email: 'rahul@acme.com',
      role: 'Backend Developer',
    },
    {
      name: 'Priya Reddy',
      email: 'priya@acme.com',
      role: 'Frontend Developer',
    },
    {
      name: 'Arjun Kumar',
      email: 'arjun@acme.com',
      role: 'Project Manager',
    },
  ],
  meeting: {
    title: 'Payment Platform Sprint Meeting',
    projectId: 'project-payment-v1',
    expectedAttendees: ['Rahul Sharma', 'Priya Reddy', 'Arjun Kumar'],
    actualAttendees: ['Rahul Sharma', 'Priya Reddy'],
    transcript:
      'Rahul Sharma: I will build the payment gateway API by Friday.\nPriya Reddy: My frontend integration is blocked until Rahul exposes the endpoints.',
  },
};

test('validateProcessRequest rejects missing or invalid company', () => {
  assert.throws(
    () => validateProcessRequest({ ...VALID_PAYLOAD, company: null }),
    /company\.name is required/,
  );
  assert.throws(
    () => validateProcessRequest({ ...VALID_PAYLOAD, company: { name: '   ' } }),
    /company\.name is required/,
  );
});

test('validateProcessRequest rejects missing or invalid employees', () => {
  assert.throws(
    () => validateProcessRequest({ ...VALID_PAYLOAD, employees: [] }),
    /employees must be a non-empty array/,
  );
  assert.throws(
    () =>
      validateProcessRequest({
        ...VALID_PAYLOAD,
        employees: [{ name: 'Rahul', email: '', role: 'Dev' }],
      }),
    /email is required/,
  );
});

test('validateProcessRequest rejects missing transcript', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...VALID_PAYLOAD,
        meeting: { ...VALID_PAYLOAD.meeting, transcript: '' },
      }),
    /transcript/,
  );
  assert.throws(
    () =>
      validateProcessRequest({
        ...VALID_PAYLOAD,
        meeting: { ...VALID_PAYLOAD.meeting, transcript: null },
      }),
    /transcript is required/,
  );
});

test('validateProcessRequest rejects invalid attendees not in employee roster', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...VALID_PAYLOAD,
        meeting: {
          ...VALID_PAYLOAD.meeting,
          expectedAttendees: ['Rahul Sharma', 'Unknown Person'],
        },
      }),
    /Invalid attendee: "Unknown Person" is not listed in employees/,
  );
});

test('validateProcessRequest rejects actual attendee not in expected attendees', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...VALID_PAYLOAD,
        meeting: {
          ...VALID_PAYLOAD.meeting,
          expectedAttendees: ['Rahul Sharma', 'Priya Reddy'],
          actualAttendees: ['Rahul Sharma', 'Arjun Kumar'],
        },
      }),
    /Invalid actual attendee: "Arjun Kumar" was not in expected attendees list/,
  );
});

test('processMeeting detects absentees and calls pipeline with expected structured output', async () => {
  let invokedPayload = null;

  const mockAiClient = async (payload) => {
    invokedPayload = payload;
    return {
      meetingId: 'payment-platform-sprint-meeting',
      meetingSummary: 'Payment API planning and blocker review.',
      tasks: [
        {
          title: 'Payment gateway API',
          assignee: 'Rahul Sharma',
          deadline: 'Friday',
          status: 'assigned',
        },
      ],
      decisions: ['Launch target confirmed.'],
      dependencies: [
        {
          blocked_task: 'Frontend integration',
          blocking_task: 'Payment gateway API',
        },
      ],
      risks: ['Tight timeline.'],
      projectStateChanges: {
        activeTasks: [{ title: 'Payment gateway API' }],
      },
      jiraResults: {
        createdIssues: ['PAY-101'],
        updatedIssues: [],
        unchangedIssues: [],
        dryRun: true,
      },
      personalizedSummaries: [
        {
          userId: 'user-rahul-sharma',
          summary: 'Recap for Rahul.',
        },
        {
          userId: 'user-arjun-kumar',
          summary: 'Arjun missed the meeting: Rahul owns payment API.',
        },
      ],
      emailDeliveries: [
        {
          recipient: 'arjun@acme.com',
          status: 'sent',
        },
      ],
      pipelineTrace: { elapsedSeconds: 0.42 },
    };
  };

  const result = await processMeeting(VALID_PAYLOAD, {
    aiServiceClient: mockAiClient,
    skipDb: true,
  });

  // 1. Check pipeline was invoked with input
  assert.ok(invokedPayload);
  assert.equal(invokedPayload.company.name, 'Acme Technologies');

  // 2. Check absentee detection (Arjun Kumar was expected but not actual)
  assert.deepEqual(result.attendeeInformation.expectedAttendees, [
    'Rahul Sharma',
    'Priya Reddy',
    'Arjun Kumar',
  ]);
  assert.deepEqual(result.attendeeInformation.actualAttendees, [
    'Rahul Sharma',
    'Priya Reddy',
  ]);
  assert.deepEqual(result.attendeeInformation.absentAttendees, ['Arjun Kumar']);

  assert.equal(result.absentUsers.length, 1);
  assert.equal(result.absentUsers[0].name, 'Arjun Kumar');
  assert.equal(result.absentUsers[0].email, 'arjun@acme.com');
  assert.equal(result.absentUsers[0].role, 'Project Manager');
  assert.equal(result.absentUsers[0].reason, 'absent_from_meeting');

  // 3. Check structured fields returned
  assert.equal(result.title, 'Payment Platform Sprint Meeting');
  assert.equal(result.projectId, 'project-payment-v1');
  assert.equal(result.meetingSummary, 'Payment API planning and blocker review.');
  assert.equal(result.tasks.length, 1);
  assert.equal(result.decisions.length, 1);
  assert.equal(result.dependencies.length, 1);
  assert.equal(result.risks.length, 1);
  assert.equal(result.jiraResults.dryRun, true);
  assert.equal(result.personalizedSummaries.length, 2);
  assert.equal(result.emailDeliveries.length, 1);
  assert.equal(result.emailDeliveries[0].recipient, 'arjun@acme.com');
  assert.equal(result.emailDeliveries[0].status, 'sent');
  assert.ok(result.pipelineTrace);
});

test('POST /api/meetings/process endpoint validates input and returns 400 on error', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    // 1. Missing transcript
    const invalidPayload = JSON.parse(JSON.stringify(VALID_PAYLOAD));
    delete invalidPayload.meeting.transcript;

    const res1 = await fetch(`http://127.0.0.1:${port}/api/meetings/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidPayload),
    });
    assert.equal(res1.status, 400);
    const body1 = await res1.json();
    assert.match(body1.error, /transcript/);

    // 2. Invalid attendee
    const invalidAttendeePayload = JSON.parse(JSON.stringify(VALID_PAYLOAD));
    invalidAttendeePayload.meeting.expectedAttendees.push('Ghost User');

    const res2 = await fetch(`http://127.0.0.1:${port}/api/meetings/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidAttendeePayload),
    });
    assert.equal(res2.status, 400);
    const body2 = await res2.json();
    assert.match(body2.error, /Invalid attendee/);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('POST /api/meetings/process endpoint successfully proxies to AI service pipeline', async () => {
  const { setAiServiceClient } = require('../src/services/meetingProcessingService');
  let receivedByAiService = null;

  setAiServiceClient(async (payload) => {
    receivedByAiService = payload;
    return {
      meetingId: 'payment-platform-sprint-meeting',
      meetingSummary: 'End-to-end meeting processed.',
      tasks: [{ title: 'Payment API' }],
      decisions: ['Approved.'],
      dependencies: [],
      risks: [],
      projectStateChanges: {},
      jiraResults: { createdIssues: [], dryRun: true },
      personalizedSummaries: [{ userId: 'user-rahul', summary: 'Good job.' }],
      emailDeliveries: [{ recipient: 'arjun@acme.com', status: 'sent' }],
      pipelineTrace: { elapsedSeconds: 0.1 },
    };
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/meetings/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(VALID_PAYLOAD),
    });

    assert.equal(res.status, 200);
    const data = await res.json();

    assert.ok(receivedByAiService);
    assert.equal(data.meetingSummary, 'End-to-end meeting processed.');
    assert.equal(data.attendeeInformation.absentAttendees[0], 'Arjun Kumar');
    assert.equal(data.absentUsers[0].name, 'Arjun Kumar');
    assert.equal(data.absentUsers[0].role, 'Project Manager');
    assert.equal(data.personalizedSummaries.length, 1);
    assert.equal(data.emailDeliveries.length, 1);
    assert.equal(data.emailDeliveries[0].recipient, 'arjun@acme.com');
    assert.equal(data.emailDeliveries[0].status, 'sent');
  } finally {
    setAiServiceClient(null);
    await new Promise((resolve) => server.close(resolve));
  }
});
