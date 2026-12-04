const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');

const app = require('../src/app');
const {
  validateProcessRequest,
  processMeeting,
  setAiServiceClient,
} = require('../src/services/meetingProcessingService');

const E2E_REALISTIC_PAYLOAD = {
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
    title: 'Payment Platform Sprint Planning & Architecture Review',
    projectId: 'project-payment-v1',
    date: '2026-09-18T10:00:00Z',
    expectedAttendees: ['Rahul Sharma', 'Priya Reddy', 'Arjun Kumar'],
    actualAttendees: ['Rahul Sharma', 'Priya Reddy'],
    transcript:
      'Rahul Sharma: I will build the payment gateway API by Friday, September 18.\n' +
      'Priya Reddy: My frontend checkout integration is blocked until Rahul finishes the payment API.\n' +
      'Rahul Sharma: We agreed to adopt Stripe for payment processing and delay the release to Wednesday, September 23.\n' +
      'Priya Reddy: Arjun is absent today, but this release delay directly affects his client roadmap and sprint delivery milestones. Arjun needs to update the stakeholder timeline.',
  },
};

test('Phase 17 E2E Happy Path: Complete Meeting Intelligence User Journey', async () => {
  let receivedAiPayload = null;

  const mockAiClient = async (payload) => {
    receivedAiPayload = payload;
    return {
      meetingId: 'meeting-payment-platform',
      projectId: payload.meeting.projectId,
      title: payload.meeting.title,
      date: payload.meeting.date,
      meetingSummary:
        'The team discussed payment gateway implementation and release schedule adjustments. Rahul committed to delivering the payment API by Friday, while Priya noted her frontend checkout work is blocked until endpoints are available. The team confirmed adopting Stripe and postponed the beta release to September 23, requiring Arjun to revise client roadmaps.',
      tasks: [
        {
          title: 'Build payment gateway API',
          assignee: 'Rahul Sharma',
          deadline: 'Friday, September 18',
          status: 'todo',
        },
        {
          title: 'Frontend checkout integration',
          assignee: 'Priya Reddy',
          deadline: 'Next Monday',
          status: 'todo',
        },
      ],
      decisions: [
        {
          summary: 'Adopt Stripe as primary payment provider and reschedule beta release to September 23.',
          source_type: 'explicit',
        },
      ],
      deadlines: [
        {
          subject: 'Payment Gateway API',
          deadline: 'Friday, September 18',
        },
        {
          subject: 'Beta Release',
          deadline: 'Wednesday, September 23',
        },
      ],
      dependencies: [
        {
          blocked_task: 'Frontend checkout integration',
          blocking_task: 'Build payment gateway API',
        },
      ],
      risks: [
        {
          description: 'Payment API timeline creates critical path schedule delay for client release.',
          severity: 'high',
          blockingTask: 'Build payment gateway API',
        },
      ],
      projectStateChanges: {
        activeTasks: [
          { title: 'Build payment gateway API', status: 'todo' },
          { title: 'Frontend checkout integration', status: 'todo' },
        ],
        dependencies: [
          { blocked_task: 'Frontend checkout integration', blocking_task: 'Build payment gateway API' },
        ],
      },
      projectImpact: {
        blockedTasks: [
          { title: 'Frontend checkout integration', assignee: 'Priya Reddy' },
        ],
        unblockedTasks: [],
        affectedTasks: [
          { title: 'Frontend checkout integration', impactType: 'direct', depth: 1 },
        ],
      },
      changes: [
        { subject: 'Beta Release Target', newDeadline: 'Wednesday, September 23' },
      ],
      jiraResults: {
        dryRun: true,
        createdIssues: [
          { key: 'PAY-101', summary: 'Build payment gateway API', assignee: 'Rahul Sharma' },
          { key: 'PAY-102', summary: 'Frontend checkout integration', assignee: 'Priya Reddy' },
        ],
        updatedIssues: [],
        taskMappings: {
          'Build payment gateway API': 'PAY-101',
          'Frontend checkout integration': 'PAY-102',
        },
      },
      personalizedSummaries: [
        {
          userId: 'user-arjun-kumar',
          summary:
            'Hi Arjun, here is your executive briefing for the Payment Platform meeting you were absent from. The team decided to delay the beta release to September 23. You need to update client roadmaps and delivery milestones accordingly.',
          actionItems: [
            { title: 'Update stakeholder timeline for September 23 release', deadline: 'Monday' },
          ],
          relevantDecisions: [
            'Adopt Stripe as primary payment provider and reschedule beta release to September 23.',
          ],
          deadlineChanges: [
            { subject: 'Beta Release Target', newDeadline: 'Wednesday, September 23' },
          ],
          blockedTasks: [
            {
              title: 'Frontend checkout integration',
              status: 'blocked',
              blockingPrerequisites: ['Build payment gateway API'],
            },
          ],
        },
      ],
      emailDeliveries: [
        {
          recipient: 'arjun@acme.com',
          status: 'sent',
          subject: 'Briefing: Payment Platform Sprint Planning & Architecture Review',
        },
      ],
      pipelineTrace: {
        elapsedSeconds: 0.85,
        stages: {
          '6_store_semantic_memory': { storedChunkCount: 4 },
          '8_jira_dry_run': { createdCount: 2 },
          '12_email_automation': { sentCount: 1 },
        },
      },
    };
  };

  const result = await processMeeting(E2E_REALISTIC_PAYLOAD, {
    aiServiceClient: mockAiClient,
    skipDb: true,
  });

  // 1. Ingestion & metadata
  assert.ok(receivedAiPayload, 'AI client was invoked with meeting payload');
  assert.equal(result.title, 'Payment Platform Sprint Planning & Architecture Review');
  assert.equal(result.projectId, 'project-payment-v1');
  assert.equal(result.company.name, 'Acme Technologies');

  // 2. Summary
  assert.ok(result.meetingSummary.includes('payment gateway implementation'));

  // 3. Tasks
  assert.equal(result.tasks.length, 2);
  assert.equal(result.tasks[0].title, 'Build payment gateway API');
  assert.equal(result.tasks[0].assignee, 'Rahul Sharma');
  assert.equal(result.tasks[0].deadline, 'Friday, September 18');

  // 4. Decisions
  assert.equal(result.decisions.length, 1);
  assert.ok(result.decisions[0].summary.includes('Stripe'));

  // 5. Deadlines
  assert.equal(result.deadlines.length, 2);

  // 6. Dependencies
  assert.equal(result.dependencies.length, 1);
  assert.equal(result.dependencies[0].blocked_task, 'Frontend checkout integration');
  assert.equal(result.dependencies[0].blocking_task, 'Build payment gateway API');

  // 7. Project state changes & Project impact
  assert.ok(result.projectStateChanges.activeTasks.length >= 2);
  assert.equal(result.projectImpact.blockedTasks.length, 1);
  assert.equal(result.projectImpact.blockedTasks[0].assignee, 'Priya Reddy');

  // 8. Jira synchronization (Dry run)
  assert.equal(result.jiraResults.dryRun, true);
  assert.equal(result.jiraResults.createdIssues.length, 2);
  assert.equal(result.jiraResults.taskMappings['Build payment gateway API'], 'PAY-101');

  // 9. Absentee detection (Arjun Kumar absent)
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

  // 10. Personalized summary for absent employee
  assert.equal(result.personalizedSummaries.length, 1);
  assert.ok(result.personalizedSummaries[0].summary.includes('Arjun'));
  assert.ok(result.personalizedSummaries[0].actionItems.length > 0);

  // 11. Email delivery status
  assert.equal(result.emailDeliveries.length, 1);
  assert.equal(result.emailDeliveries[0].recipient, 'arjun@acme.com');
  assert.equal(result.emailDeliveries[0].status, 'sent');
});

test('Phase 17 Failure Testing: Invalid transcript rejected with 400', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...E2E_REALISTIC_PAYLOAD,
        meeting: { ...E2E_REALISTIC_PAYLOAD.meeting, transcript: '   ' },
      }),
    /transcript cannot be empty/,
  );
});

test('Phase 17 Failure Testing: Missing employee in roster rejected with 400', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...E2E_REALISTIC_PAYLOAD,
        meeting: {
          ...E2E_REALISTIC_PAYLOAD.meeting,
          expectedAttendees: ['Rahul Sharma', 'External Guest'],
        },
      }),
    /Invalid attendee: "External Guest" is not listed in employees/,
  );
});

test('Phase 17 Failure Testing: Invalid actual attendee rejected with 400', () => {
  assert.throws(
    () =>
      validateProcessRequest({
        ...E2E_REALISTIC_PAYLOAD,
        meeting: {
          ...E2E_REALISTIC_PAYLOAD.meeting,
          expectedAttendees: ['Rahul Sharma', 'Priya Reddy'],
          actualAttendees: ['Rahul Sharma', 'Arjun Kumar'],
        },
      }),
    /Invalid actual attendee: "Arjun Kumar" was not in expected attendees list/,
  );
});

test('Phase 17 Edge Case: 100% attendance (no absentees)', async () => {
  const allPresentPayload = {
    ...E2E_REALISTIC_PAYLOAD,
    meeting: {
      ...E2E_REALISTIC_PAYLOAD.meeting,
      expectedAttendees: ['Rahul Sharma', 'Priya Reddy'],
      actualAttendees: ['Rahul Sharma', 'Priya Reddy'],
    },
  };

  const mockAiClient = async () => ({
    meetingId: 'all-present-meeting',
    meetingSummary: 'Full attendance meeting.',
    tasks: [],
    decisions: [],
    dependencies: [],
    risks: [],
    projectStateChanges: {},
    jiraResults: { dryRun: true },
    personalizedSummaries: [],
    emailDeliveries: [],
  });

  const result = await processMeeting(allPresentPayload, {
    aiServiceClient: mockAiClient,
    skipDb: true,
  });

  assert.equal(result.attendeeInformation.absentAttendees.length, 0);
  assert.equal(result.absentUsers.length, 0);
  assert.equal(result.emailDeliveries.length, 0);
});

test('Phase 17 Partial Failure Testing: Jira synchronization failure', async () => {
  const mockAiWithJiraFailure = async () => ({
    meetingId: 'partial-fail-meeting',
    meetingSummary: 'Summary succeeded despite Jira error.',
    tasks: [{ title: 'Deploy service' }],
    decisions: ['Approve PR'],
    dependencies: [],
    risks: [],
    projectStateChanges: {},
    jiraResults: {
      status: 'failed',
      error: 'Jira REST API 401 Unauthorized: Expired API token',
    },
    personalizedSummaries: [],
    emailDeliveries: [],
  });

  const result = await processMeeting(E2E_REALISTIC_PAYLOAD, {
    aiServiceClient: mockAiWithJiraFailure,
    skipDb: true,
  });

  // Jira failed
  assert.equal(result.jiraResults.status, 'failed');
  assert.ok(result.jiraResults.error.includes('401 Unauthorized'));

  // But core analysis succeeded without being masked
  assert.equal(result.tasks.length, 1);
  assert.equal(result.decisions.length, 1);
  assert.equal(result.meetingSummary, 'Summary succeeded despite Jira error.');
});

test('Phase 17 Partial Failure Testing: Email delivery failure', async () => {
  const mockAiWithEmailFailure = async () => ({
    meetingId: 'email-fail-meeting',
    meetingSummary: 'Meeting analyzed successfully.',
    tasks: [],
    decisions: [],
    dependencies: [],
    risks: [],
    projectStateChanges: {},
    jiraResults: { dryRun: true },
    personalizedSummaries: [{ userId: 'user-arjun', summary: 'Recap for Arjun.' }],
    emailDeliveries: [
      {
        recipient: 'arjun@acme.com',
        status: 'failed',
        error: 'SMTP connection refused: mail.acme.com:587',
      },
    ],
  });

  const result = await processMeeting(E2E_REALISTIC_PAYLOAD, {
    aiServiceClient: mockAiWithEmailFailure,
    skipDb: true,
  });

  assert.equal(result.emailDeliveries.length, 1);
  assert.equal(result.emailDeliveries[0].status, 'failed');
  assert.ok(result.emailDeliveries[0].error.includes('SMTP connection refused'));
});

test('Phase 17 Failure Testing: AI service failure returns 500/502 with clear message', async () => {
  setAiServiceClient(async () => {
    throw new Error('AI Service connection refused at http://127.0.0.1:8000');
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/meetings/process`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(E2E_REALISTIC_PAYLOAD),
    });

    assert.equal(res.status, 502);
    const body = await res.json();
    assert.ok(body.error.includes('AI Service connection refused'));
  } finally {
    setAiServiceClient(null);
    await new Promise((resolve) => server.close(resolve));
  }
});
