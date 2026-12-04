import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import App from '../App';
import MeetingHistory from '../pages/MeetingHistory';
import MeetingRoom from '../pages/MeetingRoom';
import * as api from '../services/api';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    checkBackendHealth: vi.fn().mockResolvedValue({ status: 'ok' }),
    listMeetingSessions: vi.fn().mockResolvedValue({ meetings: [] }),
    createMeetingSession: vi.fn(),
    joinMeetingSession: vi.fn(),
    leaveMeetingSession: vi.fn().mockResolvedValue({ meeting: {} }),
    addMeetingTranscript: vi.fn(),
    endMeetingSession: vi.fn(),
    processMeetingSession: vi.fn(),
    subscribeMeetingEvents: vi.fn(() => () => {}),
  };
});

describe('MeetMind Auth -> 3-Option Workspace -> Live Room & History Flow', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    api.checkBackendHealth.mockResolvedValue({ status: 'ok' });
    api.listMeetingSessions.mockResolvedValue({ meetings: [] });
  });

  it('shows authentication first and lands on the 3 primary meeting options after sign-in', async () => {
    render(<App />);

    expect(screen.getByText('Sign in to Workspace')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Akhil Sharma'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Start a Meeting' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Join a Meeting' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Meeting History & Transcripts' })).toBeInTheDocument();
    });
  });

  it('renders live room transcript input, logs discussion line, and ends meeting', async () => {
    const baseMeeting = {
      id: 'mtg-101',
      roomCode: 'MM-9X2K',
      title: 'Architecture Review',
      projectId: 'project-meetmind-core',
      status: 'live',
      startedAt: new Date().toISOString(),
      expectedAttendees: ['Akhil Sharma', 'Priya Reddy'],
      actualAttendees: ['Akhil Sharma'],
      absentAttendees: ['Priya Reddy'],
      participantEvents: [
        {
          name: 'Akhil Sharma',
          role: 'Lead Backend Engineer',
          status: 'present',
          isActive: true,
          joinedAt: new Date().toISOString(),
        },
        {
          name: 'Priya Reddy',
          role: 'Frontend Developer',
          status: 'invited',
          isActive: false,
        },
      ],
      transcriptEntries: [],
      transcriptText: '',
    };

    const updatedMeeting = {
      ...baseMeeting,
      transcriptEntries: [
        {
          id: 'line-1',
          speaker: 'Akhil Sharma',
          text: 'We agreed to deploy token rotation by Friday.',
          source: 'chat',
          timestamp: new Date().toISOString(),
        },
      ],
      transcriptText: 'Akhil Sharma: We agreed to deploy token rotation by Friday.',
    };

    const endedMeeting = {
      ...updatedMeeting,
      status: 'completed',
      endedAt: new Date().toISOString(),
      durationSeconds: 120,
      intelligenceResult: {
        meetingId: 'mtg-101',
        title: 'Architecture Review',
        meetingSummary: 'Token rotation deployment confirmed.',
      },
    };

    api.addMeetingTranscript.mockResolvedValueOnce({ meeting: updatedMeeting });
    api.endMeetingSession.mockResolvedValueOnce({ meeting: endedMeeting });

    const onMeetingEnded = vi.fn();

    render(
      <MeetingRoom
        initialMeeting={baseMeeting}
        currentUser={{ name: 'Akhil Sharma', email: 'akhil@acme.com', role: 'Lead Backend Engineer' }}
        onMeetingEnded={onMeetingEnded}
        onLeaveRoom={vi.fn()}
      />
    );

    const input = screen.getByLabelText('Transcript statement');
    fireEvent.change(input, { target: { value: 'We agreed to deploy token rotation by Friday.' } });
    fireEvent.click(screen.getByRole('button', { name: /log/i }));

    await waitFor(() => {
      expect(api.addMeetingTranscript).toHaveBeenCalledWith('mtg-101', expect.objectContaining({
        speaker: 'Akhil Sharma',
        text: 'We agreed to deploy token rotation by Friday.',
      }));
      expect(screen.getByText('We agreed to deploy token rotation by Friday.')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /end meeting & collect summary/i }));

    await waitFor(() => {
      expect(api.endMeetingSession).toHaveBeenCalledWith('mtg-101', { autoProcess: true });
      expect(onMeetingEnded).toHaveBeenCalledWith(endedMeeting);
    });
  });

  it('displays held time window, attendance, and full transcript in MeetingHistory', async () => {
    const heldMeeting = {
      id: 'mtg-202',
      roomCode: 'MM-4B7Q',
      title: 'Sprint Retrospective',
      projectId: 'project-alpha',
      status: 'completed',
      startedAt: '2026-12-04T06:00:00.000Z',
      endedAt: '2026-12-04T06:25:00.000Z',
      durationSeconds: 1500,
      expectedAttendees: ['Akhil Sharma', 'Priya Reddy'],
      actualAttendees: ['Akhil Sharma'],
      absentAttendees: ['Priya Reddy'],
      participantEvents: [
        { name: 'Akhil Sharma', status: 'present', joinedAt: '2026-12-04T06:00:00.000Z' },
        { name: 'Priya Reddy', status: 'absent' },
      ],
      transcriptEntries: [
        {
          id: 'l1',
          speaker: 'Akhil Sharma',
          text: 'Auth service latency improved by 40 percent.',
          source: 'speech',
          timestamp: '2026-12-04T06:05:00.000Z',
        },
      ],
      transcriptText: 'Akhil Sharma: Auth service latency improved by 40 percent.',
      intelligenceResult: null,
    };

    api.listMeetingSessions.mockResolvedValueOnce({ meetings: [heldMeeting] });

    render(
      <MeetingHistory
        onOpenResults={vi.fn()}
        onJoinRoom={vi.fn()}
        onBack={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText('Sprint Retrospective').length).toBeGreaterThan(0);
      expect(screen.getByText(/Auth service latency improved by 40 percent/i)).toBeInTheDocument();
      expect(screen.getAllByText(/25m 00s/i).length).toBeGreaterThan(0);
    });
  });
});
