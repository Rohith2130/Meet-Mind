import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MeetingResults, { computeStageChecklist, buildDependencyChains } from '../pages/MeetingResults';

describe('MeetingResults Component & computeStageChecklist', () => {
  const sampleSuccessResult = {
    meetingId: 'meeting-test-101',
    projectId: 'project-payment-v1',
    title: 'Payment Gateway Sprint Review',
    date: '2026-09-18T10:00:00Z',
    company: { name: 'Acme Technologies' },
    meetingSummary: 'Engineers discussed payment gateway API development and release timelines.',
    tasks: [
      { title: 'Build payment gateway API', assignee: 'Rahul Sharma', deadline: 'Friday', status: 'todo' },
      { title: 'Integrate frontend checkout', assignee: 'Priya Reddy', deadline: 'Next Monday', status: 'todo' },
    ],
    decisions: ['Approve OpenAPI specifications for payment endpoints'],
    dependencies: [
      { blocking_task: 'Build payment gateway API', blocked_task: 'Integrate frontend checkout' },
    ],
    risks: [
      {
        description: 'Authentication delay creates regression risk for release target',
        severity: 'high',
        blockingTask: 'Build payment gateway API',
      },
    ],
    projectImpact: {
      blockedTasks: [
        { title: 'Integrate frontend checkout', assignee: 'Priya Reddy' },
      ],
      unblockedTasks: [
        { title: 'API Documentation' },
      ],
      affectedTasks: [
        { title: 'End-to-End QA Testing', impactType: 'transitive', depth: 2 },
      ],
    },
    changes: [
      { subject: 'Release Target Date', newDeadline: 'Wednesday, September 23' },
    ],
    attendeeInformation: {
      expectedAttendees: ['Rahul Sharma', 'Priya Reddy', 'Arjun Kumar'],
      actualAttendees: ['Rahul Sharma', 'Priya Reddy'],
      absentAttendees: ['Arjun Kumar'],
    },
    absentUsers: [
      { userId: 'arjun-kumar', name: 'Arjun Kumar', role: 'Project Manager', email: 'arjun@acme.com' },
    ],
    personalizedSummaries: [
      {
        userId: 'arjun-kumar',
        summary: 'Arjun, you missed the payment platform review. Priya is blocked on Rahul.',
        actionItems: [{ title: 'Track payment deliverables', deadline: 'Friday' }],
        relevantDecisions: ['Approve OpenAPI specifications for payment endpoints'],
        deadlineChanges: [{ subject: 'Release Target Date', newDeadline: 'Wednesday, September 23' }],
      },
    ],
    jiraResults: {
      dryRun: true,
      createdIssues: [{ key: 'PROJ-101', assignee: 'Rahul Sharma' }],
      updatedIssues: [{ key: 'PROJ-100', assignee: 'Priya Reddy' }],
      taskMappings: { 'Build payment gateway API': 'PROJ-101' },
    },
    emailDeliveries: [
      { recipient: 'arjun@acme.com', status: 'sent' },
    ],
    pipelineTrace: {
      stages: {
        '6_store_semantic_memory': { storedChunkCount: 5 },
      },
    },
  };

  it('renders fallback when no result is provided', () => {
    const onNavigate = vi.fn();
    render(<MeetingResults result={null} onNavigate={onNavigate} />);

    expect(screen.getByText('No Meeting Processed Yet')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /go to meeting creation/i });
    fireEvent.click(button);
    expect(onNavigate).toHaveBeenCalledWith('new-meeting');
  });

  it('computes checklist with all successful stages for valid response', () => {
    const checklist = computeStageChecklist(sampleSuccessResult);
    expect(checklist).toHaveLength(8);

    // Ingestion
    expect(checklist.find((s) => s.id === 'ingestion').status).toBe('success');
    // Analysis
    expect(checklist.find((s) => s.id === 'analysis').status).toBe('success');
    // Jira
    expect(checklist.find((s) => s.id === 'jira').status).toBe('success');
    // Email
    expect(checklist.find((s) => s.id === 'email').status).toBe('success');
  });

  it('builds linear dependency chains correctly', () => {
    const deps = [
      { blocking_task: 'Authentication API', blocked_task: 'Frontend Integration' },
      { blocking_task: 'Frontend Integration', blocked_task: 'Testing' },
    ];
    const chains = buildDependencyChains(deps);
    expect(chains).toHaveLength(1);
    expect(chains[0]).toEqual(['Authentication API', 'Frontend Integration', 'Testing']);
  });

  it('renders meeting information header, date, and summary', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('Payment Gateway Sprint Review')).toBeInTheDocument();
    expect(screen.getByText(/project-payment-v1/i)).toBeInTheDocument();
    expect(screen.getByText('meeting-test-101')).toBeInTheDocument();
    expect(screen.getByText('Acme Technologies')).toBeInTheDocument();
    expect(screen.getByText(/Engineers discussed payment gateway API development/i)).toBeInTheDocument();
  });

  it('renders attendance overview with expected, present, and absent counts', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('Attendance Overview')).toBeInTheDocument();
    expect(screen.getByTestId('attendance-expected')).toHaveTextContent('3');
    expect(screen.getByTestId('attendance-present')).toHaveTextContent('2');
    expect(screen.getByTestId('attendance-absent')).toHaveTextContent('1');

    // Shows absent employee name
    expect(screen.getAllByText('Arjun Kumar').length).toBeGreaterThanOrEqual(1);
  });

  it('renders action items table with owner, deadline, and Jira issue', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getAllByText('Build payment gateway API').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Rahul Sharma').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Friday')).toBeInTheDocument();
    expect(screen.getAllByText('PROJ-101').length).toBeGreaterThanOrEqual(1);
  });

  it('renders decisions confirmed and risks with severity', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getAllByText(/Approve OpenAPI specifications for payment endpoints/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Identified Risks (1)')).toBeInTheDocument();
    expect(screen.getByText(/Authentication delay creates regression risk/i)).toBeInTheDocument();
    expect(screen.getByText('HIGH SEVERITY')).toBeInTheDocument();
  });

  it('renders visual dependency critical path and project impact (Phase 9)', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    // Dependencies
    expect(screen.getByText('Dependency Intelligence (1)')).toBeInTheDocument();
    expect(screen.getByText('Visual Workflow & Critical Path:')).toBeInTheDocument();

    // Project Impact: blocked, unblocked, affected, and deadline changes
    expect(screen.getByText(/Project Impact & State Transitions/i)).toBeInTheDocument();
    expect(screen.getByText('Blocked Tasks (1)')).toBeInTheDocument();
    expect(screen.getByText('Unblocked Tasks (1)')).toBeInTheDocument();
    expect(screen.getByText('API Documentation')).toBeInTheDocument();
    expect(screen.getByText('Affected Tasks (1)')).toBeInTheDocument();
    expect(screen.getByText('End-to-End QA Testing')).toBeInTheDocument();
    expect(screen.getAllByText(/Wednesday, September 23/i).length).toBeGreaterThanOrEqual(1);
  });

  it('renders Jira actions and clearly distinguishes DRY RUN from LIVE', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('DRY RUN — SIMULATED MODE')).toBeInTheDocument();
    expect(screen.getByText('PROJ-101 created')).toBeInTheDocument();
    expect(screen.getByText('PROJ-101 assigned to Rahul Sharma')).toBeInTheDocument();
    expect(screen.getByText('PROJ-100 updated')).toBeInTheDocument();
  });

  it('handles live Jira mode badge when dryRun is false', () => {
    const liveResult = {
      ...sampleSuccessResult,
      jiraResults: {
        ...sampleSuccessResult.jiraResults,
        dryRun: false,
      },
    };
    render(<MeetingResults result={liveResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('LIVE JIRA SYNCHRONIZATION')).toBeInTheDocument();
  });

  it('renders personalized absentee summary and verified email status', () => {
    render(<MeetingResults result={sampleSuccessResult} onNavigate={vi.fn()} />);

    expect(screen.getAllByText('Arjun Kumar').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('arjun@acme.com')).toBeInTheDocument();
    expect(screen.getByText('Project Manager')).toBeInTheDocument();

    // Email status verification badges
    expect(screen.getByText('✓ Summary generated')).toBeInTheDocument();
    expect(screen.getByText('✓ Email sent')).toBeInTheDocument();

    // Expand brief
    const toggleButton = screen.getByRole('button', { name: /view brief/i });
    fireEvent.click(toggleButton);

    expect(screen.getByText(/Arjun, you missed the payment platform review/i)).toBeInTheDocument();
    expect(screen.getByText(/Track payment deliverables/i)).toBeInTheDocument();

    // Collapse brief
    const hideButton = screen.getByRole('button', { name: /hide brief/i });
    fireEvent.click(hideButton);
    expect(screen.queryByText(/Arjun, you missed the payment platform review/i)).not.toBeInTheDocument();
  });

  it('handles email delivery failure with ✕ Email failed and error message', () => {
    const emailFailedResult = {
      ...sampleSuccessResult,
      emailDeliveries: [
        { recipient: 'arjun@acme.com', status: 'failed', error: 'SMTP connection timeout to mail.acme.com' },
      ],
    };

    render(<MeetingResults result={emailFailedResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('Partial Pipeline Warning')).toBeInTheDocument();
    expect(screen.getByText('✕ Email failed')).toBeInTheDocument();
    expect(screen.getAllByText(/SMTP connection timeout to mail.acme.com/i).length).toBeGreaterThanOrEqual(1);
  });

  it('handles Jira partial failure without masking successful stages', () => {
    const partialFailureResult = {
      ...sampleSuccessResult,
      jiraResults: {
        status: 'failed',
        error: 'Jira REST API 401 Unauthorized: Invalid API Token',
      },
    };

    render(<MeetingResults result={partialFailureResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('Partial Pipeline Warning')).toBeInTheDocument();
    expect(screen.getByText(/Jira synchronization failed: Jira REST API 401 Unauthorized/i)).toBeInTheDocument();
    expect(screen.getByText('Meeting Ingestion & Validation')).toBeInTheDocument();
    expect(screen.getByText('Meeting Intelligence Analysis')).toBeInTheDocument();
  });

  it('renders correctly when all expected attendees attended (no absentees)', () => {
    const fullAttendanceResult = {
      ...sampleSuccessResult,
      attendeeInformation: {
        expectedAttendees: ['Rahul Sharma', 'Priya Reddy'],
        actualAttendees: ['Rahul Sharma', 'Priya Reddy'],
        absentAttendees: [],
      },
      absentUsers: [],
      personalizedSummaries: [],
      emailDeliveries: [],
    };

    render(<MeetingResults result={fullAttendanceResult} onNavigate={vi.fn()} />);

    expect(screen.getByText('All Expected Attendees Attended')).toBeInTheDocument();
    expect(screen.getByText(/No absentee briefing emails were required for this session/i)).toBeInTheDocument();
    expect(screen.getByTestId('attendance-absent')).toHaveTextContent('0');
  });
});
