import React, { useEffect, useState } from 'react';
import {
  Video,
  LogIn,
  History,
  ArrowRight,
  Clock,
  Users,
  Radio,
  FileText,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import { listMeetingSessions } from '../services/api';
import { formatHeldWindow } from '../utils/meetingTime';

export default function HomeHub({
  currentUser,
  company,
  employees = [],
  onNavigate,
  onOpenRoom,
  onViewHistorySession,
}) {
  const [meetings, setMeetings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await listMeetingSessions();
        if (active && Array.isArray(data.meetings)) {
          setMeetings(data.meetings);
        }
      } catch {
        // Keep graceful empty state when backend is unreachable
      } finally {
        if (active) setIsLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const activeMeetings = meetings.filter((m) => m.status === 'live' || m.status === 'scheduled');
  const heldMeetings = meetings.filter((m) => m.status === 'completed');

  const primaryActions = [
    {
      id: 'start-meeting',
      step: '01',
      title: 'Start a Meeting',
      subtitle: 'Launch a live client meeting room right now or schedule one with invitees and a room code.',
      cta: 'Launch Meeting Setup',
      icon: Video,
      accent: 'from-brand-600/25 via-indigo-600/10 to-transparent border-brand-500/30 hover:border-brand-400/60',
      iconBg: 'bg-brand-600 text-white shadow-lg shadow-brand-600/30',
      badge: 'Host Room',
      badgeVariant: 'brand',
      onClick: () => onNavigate('start-meeting'),
    },
    {
      id: 'join-meeting',
      step: '02',
      title: 'Join a Meeting',
      subtitle: 'Enter a meeting code (e.g. MM-XXXX) or pick an active live room to attend and record your presence.',
      cta: activeMeetings.length > 0 ? `Join Live (${activeMeetings.length} Active)` : 'Enter Room Code',
      icon: LogIn,
      accent: 'from-emerald-600/20 via-teal-600/10 to-transparent border-emerald-500/30 hover:border-emerald-400/60',
      iconBg: 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30',
      badge: activeMeetings.length > 0 ? `${activeMeetings.length} Live / Open` : 'Attend',
      badgeVariant: 'emerald',
      onClick: () => onNavigate('join-meeting'),
    },
    {
      id: 'history',
      step: '03',
      title: 'Meeting History & Transcripts',
      subtitle: 'Inspect held meeting time windows, attendance records, full speaker transcripts, and AI summaries.',
      cta: `Browse History (${heldMeetings.length})`,
      icon: History,
      accent: 'from-cyan-600/20 via-sky-600/10 to-transparent border-cyan-500/30 hover:border-cyan-400/60',
      iconBg: 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/30',
      badge: `${meetings.length} Recorded`,
      badgeVariant: 'cyan',
      onClick: () => onNavigate('history'),
    },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Header */}
      <div className="relative overflow-hidden rounded-2xl glass-card p-6 md:p-8 border border-slate-800/90 bg-gradient-to-r from-surface-900 via-surface-900 to-brand-950/30">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2.5">
              <Badge variant="brand" size="sm">
                <Sparkles className="w-3 h-3 mr-1" />
                {company?.name || 'Acme Technologies'}
              </Badge>
              <Badge variant="emerald" size="sm" dot>
                Signed in as {currentUser?.name}
              </Badge>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Welcome back, {currentUser?.name?.split(' ')[0] || 'Team'}
            </h1>
            <p className="mt-1.5 text-sm text-slate-300 max-w-2xl">
              Choose an action below to host a live meeting, join an active session, or review held meeting times, transcripts, and AI intelligence summaries.
            </p>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-300 shrink-0">
            <div className="px-4 py-3 rounded-xl bg-surface-950/60 border border-slate-800 text-center">
              <div className="text-lg font-bold text-white">{activeMeetings.length}</div>
              <div className="text-[11px] text-slate-400">Active Rooms</div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-surface-950/60 border border-slate-800 text-center">
              <div className="text-lg font-bold text-white">{heldMeetings.length}</div>
              <div className="text-[11px] text-slate-400">Held Meetings</div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-surface-950/60 border border-slate-800 text-center">
              <div className="text-lg font-bold text-white">{employees.length}</div>
              <div className="text-[11px] text-slate-400">Team Members</div>
            </div>
          </div>
        </div>
      </div>

      {/* Primary 3 Options */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {primaryActions.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.id}
              type="button"
              onClick={action.onClick}
              className={`group text-left rounded-2xl glass-card p-6 border bg-gradient-to-br ${action.accent} transition-all duration-200 hover:-translate-y-1 hover:shadow-xl flex flex-col justify-between cursor-pointer`}
            >
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${action.iconBg}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={action.badgeVariant} size="sm">
                      {action.badge}
                    </Badge>
                    <span className="text-xs font-mono text-slate-500">{action.step}</span>
                  </div>
                </div>

                <h2 className="text-xl font-bold text-white tracking-tight group-hover:text-brand-200 transition-colors">
                  {action.title}
                </h2>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  {action.subtitle}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-sm font-semibold text-white">
                <span>{action.cta}</span>
                <ArrowRight className="w-4 h-4 text-slate-300 group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Live & Recent Meetings Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card
          title="Live & Scheduled Rooms"
          subtitle="Jump straight into an ongoing or upcoming meeting"
          icon={Radio}
          actions={
            <Button size="sm" variant="ghost" onClick={() => onNavigate('join-meeting')}>
              View All
            </Button>
          }
        >
          {isLoading ? (
            <p className="text-sm text-slate-400 py-4">Loading meeting rooms...</p>
          ) : activeMeetings.length === 0 ? (
            <div className="py-6 text-center space-y-3">
              <p className="text-sm text-slate-400">No live or scheduled meetings right now.</p>
              <Button size="sm" variant="primary" icon={Video} onClick={() => onNavigate('start-meeting')}>
                Start a New Meeting
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {activeMeetings.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="p-3.5 rounded-xl bg-surface-900/70 border border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge variant={m.status === 'live' ? 'emerald' : 'amber'} size="sm" dot>
                        {m.status === 'live' ? 'LIVE' : 'Scheduled'}
                      </Badge>
                      <span className="text-xs font-mono text-brand-300">{m.roomCode}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-white truncate mt-1">{m.title}</h4>
                    <div className="flex items-center gap-3 text-xs text-slate-400 mt-1">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {formatHeldWindow(m)}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {m.actualAttendees?.length || 0} present
                      </span>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={LogIn}
                    onClick={() => onOpenRoom(m.roomCode)}
                  >
                    Join
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Recently Held Meetings"
          subtitle="Completed meetings with held time windows and transcripts"
          icon={FileText}
          actions={
            <Button size="sm" variant="ghost" onClick={() => onNavigate('history')}>
              Open History
            </Button>
          }
        >
          {isLoading ? (
            <p className="text-sm text-slate-400 py-4">Loading held meetings...</p>
          ) : heldMeetings.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-slate-400">
                No completed meetings yet. Start a meeting and end it to record its held time and transcript.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {heldMeetings.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  onClick={() => onViewHistorySession(m)}
                  className="p-3.5 rounded-xl bg-surface-900/70 border border-slate-800 hover:border-brand-500/40 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-white truncate">{m.title}</h4>
                    {m.intelligenceResult ? (
                      <Badge variant="emerald" size="sm">
                        <CheckCircle2 className="w-3 h-3 mr-1" />
                        Summary Ready
                      </Badge>
                    ) : (
                      <Badge variant="slate" size="sm">Transcript Saved</Badge>
                    )}
                  </div>
                  <p className="text-xs text-brand-300 mt-1 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    {formatHeldWindow(m)}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Present: {m.actualAttendees?.length || 0} · Absent: {m.absentAttendees?.length || 0} · {m.transcriptEntries?.length || 0} lines
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
