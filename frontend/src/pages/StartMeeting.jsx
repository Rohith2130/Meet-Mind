import React, { useState } from 'react';
import {
  Video,
  Calendar,
  Users,
  CheckCircle2,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  Clock,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import { createMeetingSession } from '../services/api';

const PROJECT_PRESETS = [
  'project-meetmind-core',
  'project-meetmind-security',
  'project-meetmind-alpha',
  'project-payment-v1',
];

export default function StartMeeting({
  currentUser,
  company,
  employees = [],
  onRoomCreated,
  onBack,
}) {
  const defaultRosterNames = employees.map((e) => e.name);
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('project-meetmind-core');
  const [expectedAttendees, setExpectedAttendees] = useState(
    defaultRosterNames.length > 0 ? defaultRosterNames : currentUser?.name ? [currentUser.name] : [],
  );
  const [launchMode, setLaunchMode] = useState('live'); // 'live' | 'scheduled'
  const [scheduledDateTime, setScheduledDateTime] = useState(() => {
    const dt = new Date(Date.now() + 30 * 60000);
    return dt.toISOString().slice(0, 16);
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [scheduledRoom, setScheduledRoom] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const toggleAttendee = (name) => {
    if (expectedAttendees.includes(name)) {
      setExpectedAttendees(expectedAttendees.filter((n) => n !== name));
    } else {
      setExpectedAttendees([...expectedAttendees, name]);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError('');
    setScheduledRoom(null);

    if (!title.trim()) {
      setError('Please enter a meeting title.');
      return;
    }

    setIsSubmitting(true);
    try {
      const startImmediately = launchMode === 'live';
      const payload = {
        title: title.trim(),
        projectId: projectId.trim() || 'project-meetmind-core',
        company: { name: company?.name || 'Acme Technologies' },
        employees,
        expectedAttendees,
        host: currentUser,
        startImmediately,
        scheduledAt: startImmediately
          ? new Date().toISOString()
          : new Date(scheduledDateTime).toISOString(),
      };

      const data = await createMeetingSession(payload);
      if (startImmediately) {
        onRoomCreated(data.meeting);
      } else {
        setScheduledRoom(data.meeting);
      }
    } catch (err) {
      setError(err.message || 'Failed to create meeting room.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>
          Back to Options
        </Button>
        <Badge variant="brand" size="sm">
          Host: {currentUser?.name}
        </Badge>
      </div>

      {error && (
        <Alert variant="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {scheduledRoom && (
        <Alert variant="success" title="Meeting Scheduled Successfully">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
            <div>
              <p className="text-sm">
                <strong>{scheduledRoom.title}</strong> is ready. Share room code{' '}
                <span className="font-mono font-bold text-white bg-surface-900 px-2 py-0.5 rounded">
                  {scheduledRoom.roomCode}
                </span>{' '}
                with participants.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                variant="secondary"
                icon={copiedCode ? Check : Copy}
                onClick={() => handleCopyCode(scheduledRoom.roomCode)}
              >
                {copiedCode ? 'Copied' : 'Copy Code'}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={ArrowRight}
                onClick={() => onRoomCreated(scheduledRoom)}
              >
                Open Room Now
              </Button>
            </div>
          </div>
        </Alert>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <Card
            title="Start or Schedule a Meeting"
            subtitle="Create a client meeting room with automatic attendance and held-time tracking"
            icon={Video}
          >
            <div className="space-y-5">
              <Input
                label="Meeting Title"
                id="start-meeting-title"
                placeholder="e.g. Q4 Security & API Architecture Sync"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />

              <div>
                <Input
                  label="Project Identifier"
                  id="start-meeting-project"
                  placeholder="project-meetmind-core"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                />
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {PROJECT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setProjectId(preset)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-mono border transition-colors cursor-pointer ${
                        projectId === preset
                          ? 'bg-brand-600/20 border-brand-500/50 text-brand-300'
                          : 'bg-surface-900/60 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-2">
                  Launch Mode
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setLaunchMode('live')}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      launchMode === 'live'
                        ? 'bg-emerald-500/10 border-emerald-500/50 text-white'
                        : 'bg-surface-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Video className="w-4 h-4 text-emerald-400" />
                      Start Live Now
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Opens the room immediately and begins recording held time.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLaunchMode('scheduled')}
                    className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      launchMode === 'scheduled'
                        ? 'bg-brand-500/10 border-brand-500/50 text-white'
                        : 'bg-surface-900/60 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-sm">
                      <Calendar className="w-4 h-4 text-brand-400" />
                      Schedule for Later
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Generates a room code and adds it to the Join queue.
                    </p>
                  </button>
                </div>
              </div>

              {launchMode === 'scheduled' && (
                <div>
                  <label
                    htmlFor="scheduled-datetime"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    Scheduled Start Time
                  </label>
                  <div className="relative">
                    <Clock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="scheduled-datetime"
                      type="datetime-local"
                      value={scheduledDateTime}
                      onChange={(e) => setScheduledDateTime(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl glass-input text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full"
                  loading={isSubmitting}
                  icon={launchMode === 'live' ? Video : Calendar}
                >
                  {launchMode === 'live' ? 'Start Live Meeting Room' : 'Schedule Meeting & Create Code'}
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card
            title="Expected Participants"
            subtitle="Invitees who do not join before the meeting ends are flagged as absent"
            icon={Users}
            actions={
              <button
                type="button"
                onClick={() =>
                  setExpectedAttendees(
                    expectedAttendees.length === employees.length
                      ? currentUser?.name
                        ? [currentUser.name]
                        : []
                      : employees.map((e) => e.name),
                  )
                }
                className="text-xs font-semibold text-brand-400 hover:text-brand-300 cursor-pointer"
              >
                {expectedAttendees.length === employees.length ? 'Only Me' : 'Select All'}
              </button>
            }
          >
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {employees.map((emp) => {
                const selected = expectedAttendees.includes(emp.name);
                const isHost =
                  currentUser?.name &&
                  emp.name.toLowerCase() === currentUser.name.toLowerCase();
                return (
                  <button
                    key={emp.email}
                    type="button"
                    onClick={() => toggleAttendee(emp.name)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-brand-600/15 border-brand-500/40 text-white'
                        : 'bg-surface-900/50 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold truncate">{emp.name}</span>
                        {isHost && (
                          <Badge variant="emerald" size="sm">Host</Badge>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 truncate">{emp.role}</div>
                    </div>
                    <CheckCircle2
                      className={`w-5 h-5 shrink-0 ${
                        selected ? 'text-brand-400' : 'text-slate-600'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 mt-4 pt-3 border-t border-slate-800">
              {expectedAttendees.length} participant{expectedAttendees.length === 1 ? '' : 's'} invited
            </p>
          </Card>
        </div>
      </form>
    </div>
  );
}
