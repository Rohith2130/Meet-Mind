import React, { useEffect, useState } from 'react';
import {
  LogIn,
  Radio,
  Calendar,
  Clock,
  Users,
  ArrowLeft,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import { listMeetingSessions, joinMeetingSession } from '../services/api';
import { formatHeldWindow } from '../utils/meetingTime';

export default function JoinMeeting({
  currentUser,
  onJoinedRoom,
  onBack,
}) {
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [meetings, setMeetings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [joiningId, setJoiningId] = useState('');
  const [error, setError] = useState('');

  const loadRooms = async () => {
    setIsLoading(true);
    try {
      const data = await listMeetingSessions();
      const openRooms = (data.meetings || []).filter((m) => m.status !== 'completed');
      setMeetings(openRooms);
    } catch (err) {
      setError(err.message || 'Could not load active meetings.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadRooms();
  }, []);

  const handleJoin = async (idOrCode) => {
    const cleanCode = (idOrCode || '').trim();
    if (!cleanCode) {
      setError('Please enter a meeting room code (e.g. MM-4829).');
      return;
    }

    setError('');
    setJoiningId(cleanCode);
    try {
      const data = await joinMeetingSession(cleanCode, {
        name: currentUser?.name,
        email: currentUser?.email,
        role: currentUser?.role,
      });
      onJoinedRoom(data.meeting);
    } catch (err) {
      setError(err.message || 'Unable to join meeting room.');
    } finally {
      setJoiningId('');
    }
  };

  const handleCodeSubmit = (e) => {
    e.preventDefault();
    handleJoin(roomCodeInput);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>
          Back to Options
        </Button>
        <Badge variant="emerald" size="sm" dot>
          Joining as {currentUser?.name}
        </Badge>
      </div>

      {error && (
        <Alert variant="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {/* Join by Room Code */}
      <Card
        title="Join with a Meeting Code"
        subtitle="Enter the room code shared by your meeting host to attend live"
        icon={KeyRound}
      >
        <form onSubmit={handleCodeSubmit} className="flex flex-col sm:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <Input
              label="Meeting Room Code"
              id="join-room-code"
              placeholder="e.g. MM-7K2P"
              value={roomCodeInput}
              onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
              className="font-mono uppercase tracking-wider"
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            icon={LogIn}
            loading={joiningId === roomCodeInput.trim()}
            className="w-full sm:w-auto"
          >
            Join Meeting
          </Button>
        </form>
      </Card>

      {/* Active & Scheduled Rooms List */}
      <Card
        title="Live & Scheduled Meetings"
        subtitle="Select an open meeting room to join immediately and mark attendance"
        icon={Radio}
        actions={
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={loadRooms}>
            Refresh
          </Button>
        }
      >
        {isLoading ? (
          <p className="text-sm text-slate-400 py-6 text-center">Loading open meeting rooms...</p>
        ) : meetings.length === 0 ? (
          <div className="py-8 text-center space-y-2">
            <p className="text-sm text-slate-300 font-medium">No live or scheduled rooms found.</p>
            <p className="text-xs text-slate-400">
              Ask a host for a room code or start a new meeting from the home screen.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {meetings.map((meeting) => (
              <div
                key={meeting.id}
                className="p-4 rounded-xl bg-surface-900/70 border border-slate-800 hover:border-brand-500/40 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={meeting.status === 'live' ? 'emerald' : 'amber'}
                      size="sm"
                      dot
                    >
                      {meeting.status === 'live' ? 'LIVE NOW' : 'Scheduled'}
                    </Badge>
                    <span className="px-2 py-0.5 rounded bg-surface-950 border border-slate-700 font-mono text-xs text-brand-300">
                      {meeting.roomCode}
                    </span>
                    <span className="text-xs text-slate-400 font-mono">{meeting.projectId}</span>
                  </div>

                  <h3 className="text-base font-bold text-white truncate">{meeting.title}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-brand-400" />
                      {formatHeldWindow(meeting)}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-emerald-400" />
                      {meeting.actualAttendees?.length || 0} / {meeting.expectedAttendees?.length || 0} attending
                    </span>
                    {meeting.host?.name && (
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        Host: {meeting.host.name}
                      </span>
                    )}
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="sm"
                  icon={LogIn}
                  loading={joiningId === meeting.roomCode}
                  onClick={() => handleJoin(meeting.roomCode)}
                  className="shrink-0"
                >
                  {meeting.status === 'live' ? 'Join Live Room' : 'Start & Join'}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
