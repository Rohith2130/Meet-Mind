import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import MeetingCreation from '../pages/MeetingCreation';
import * as api from '../services/api';

vi.mock('../services/api');

describe('MeetingCreation Component', () => {
  const mockCompany = { name: 'Acme Technologies' };
  const mockEmployees = [
    { name: 'Rahul Sharma', email: 'rahul@acme.com', role: 'Backend Developer' },
    { name: 'Priya Reddy', email: 'priya@acme.com', role: 'Frontend Developer' },
    { name: 'Arjun Kumar', email: 'arjun@acme.com', role: 'Project Manager' },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders meeting form and calculates absentees', () => {
    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    expect(screen.getByLabelText(/meeting title/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/project identifier/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /process meeting/i })).toBeInTheDocument();

    // Default sample has Arjun Kumar as expected but not in actualAttendees (absent)
    expect(screen.getByText(/1 employee/i)).toBeInTheDocument();
  });

  it('allows loading sample fixtures', () => {
    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const authDelayButton = screen.getByRole('button', { name: /auth delay/i });
    fireEvent.click(authDelayButton);

    expect(screen.getByDisplayValue(/Authentication Status and Release Risk Review/i)).toBeInTheDocument();
    expect(screen.getByDisplayValue(/project-meetmind-alpha/i)).toBeInTheDocument();
  });

  it('submits form to processMeeting API and renders success banner', async () => {
    api.processMeeting.mockResolvedValueOnce({
      meetingId: 'payment-platform-sprint-meeting',
      title: 'Payment Platform Sprint Meeting',
      meetingSummary: 'Summary of discussion.',
      tasks: [{ title: 'Build payment API' }],
      decisions: ['Approve plan'],
      absentUsers: [{ name: 'Arjun Kumar' }],
      emailDeliveries: [{ recipient: 'arjun@acme.com', status: 'sent' }],
    });

    const onMeetingProcessed = vi.fn();

    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={onMeetingProcessed}
      />
    );

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(api.processMeeting).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(screen.getByText(/Meeting Processed Successfully!/i)).toBeInTheDocument();
      expect(screen.getByText(/1 extracted/i)).toBeInTheDocument();
      expect(screen.getByText(/1 logged/i)).toBeInTheDocument();
      expect(screen.getByText(/1 detected/i)).toBeInTheDocument();
      expect(screen.getByText(/arjun@acme.com/i)).toBeInTheDocument();
    });

    expect(onMeetingProcessed).toHaveBeenCalled();
  });

  it('displays error alert when API call fails', async () => {
    api.processMeeting.mockRejectedValueOnce(new Error('Invalid actual attendee list'));

    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText('Processing Error')).toBeInTheDocument();
      expect(screen.getByText('Invalid actual attendee list')).toBeInTheDocument();
    });
  });

  it('prevents submission and displays validation error when title is empty', async () => {
    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const titleInput = screen.getByLabelText(/meeting title/i);
    fireEvent.change(titleInput, { target: { value: '   ' } });

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    expect(screen.getByText(/Validation error: Meeting title is required/i)).toBeInTheDocument();
    expect(api.processMeeting).not.toHaveBeenCalled();
  });

  it('prevents submission and displays validation error when transcript is empty', async () => {
    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const transcriptInput = screen.getByLabelText(/meeting transcript/i);
    fireEvent.change(transcriptInput, { target: { value: '   ' } });

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    expect(screen.getByText(/Validation error: Meeting transcript cannot be empty/i)).toBeInTheDocument();
    expect(api.processMeeting).not.toHaveBeenCalled();
  });

  it('navigates to results view upon successful API processing when onNavigate is provided', async () => {
    api.processMeeting.mockResolvedValueOnce({
      meetingId: 'payment-platform-sprint-meeting',
      title: 'Payment Platform Sprint Meeting',
      meetingSummary: 'Summary of discussion.',
      tasks: [],
      decisions: [],
      absentUsers: [],
      emailDeliveries: [],
    });

    const onNavigate = vi.fn();

    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
        onNavigate={onNavigate}
      />
    );

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('results');
    });
  });

  it('prevents duplicate API submissions when double-clicked', async () => {
    // Delay resolution to simulate in-flight request
    let resolveApi;
    api.processMeeting.mockImplementationOnce(() => new Promise((resolve) => {
      resolveApi = resolve;
    }));

    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton); // Second click during processing

    expect(api.processMeeting).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveApi({
        meetingId: 'meeting-test',
        title: 'Payment Platform Sprint Meeting',
        meetingSummary: 'Done.',
        tasks: [],
        decisions: [],
        absentUsers: [],
        emailDeliveries: [],
      });
    });
  });

  it('displays network error alert when backend server is unavailable', async () => {
    api.processMeeting.mockRejectedValueOnce(new Error('Failed to fetch'));

    render(
      <MeetingCreation
        company={mockCompany}
        employees={mockEmployees}
        onMeetingProcessed={vi.fn()}
      />
    );

    const submitButton = screen.getByRole('button', { name: /process meeting/i });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText(/Network error: Unable to connect to backend server at http:\/\/localhost:3000/i)).toBeInTheDocument();
    });
  });
});
