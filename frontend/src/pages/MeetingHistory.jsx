import React, { useEffect, useState } from 'react';
import {
  History,
  Clock,
  Users,
  FileText,
  Sparkles,
  Search,
  Copy,
  Check,
  ArrowLeft,
  ArrowRight,
  LogIn,
  CheckCircle2,
  UserCheck,
  UserX,
  RefreshCw,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import {
  listMeetingSessions,
  processMeetingSession,
} from '../services/api';
import { formatHeldWindow, formatShortTime } from '../utils/meetingTime';

export default function MeetingHistory({
  initialSelectedMeeting,
  onOpenResults,
  onJoinRoom,
  onBack,
}) {
  const [meetings, setMeetings] = useState([]);
  const [selectedMeeting, setSelectedMeeting] = useState(initialSelectedMeeting || null);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'completed' | 'live' | 'scheduled'
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState('transcript'); // 'transcript' | 'attendance' | 'summary'
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessingSummary, setIsProcessingSummary] = useState(false);
  const [copiedTranscript, setCopiedTranscript] = useState(false);
  const [error, setError] = useState('');

  const loadHistory = async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await listMeetingSessions({
        status: statusFilter,
        search: searchQuery,
      });
      const list = data.meetings || [];
      setMeetings(list);
      if (selectedMeeting) {
        const refreshed = list.find((m) => m.id === selectedMeeting.id);
        if (refreshed) setSelectedMeeting(refreshed);
      } else if (list.length > 0) {
        setSelectedMeeting(list[0]);
      }
    } catch (err) {
      setError(err.message || 'Failed to load meeting history.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [statusFilter]);

  useEffect(() => {
    if (initialSelectedMeeting) {
      setSelectedMeeting(initialSelectedMeeting);
    }
  }, [initialSelectedMeeting]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadHistory();
  };

  const handleCopyTranscript = async () => {
    if (!selectedMeeting?.transcriptText) return;
    try {
      await navigator.clipboard.writeText(selectedMeeting.transcriptText);
      setCopiedTranscript(true);
      setTimeout(() => setCopiedTranscript(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleGenerateSummary = async () => {
    if (!selectedMeeting?.id || isProcessingSummary) return;
    setError('');
    setIsProcessingSummary(true);
    try {
      const data = await processMeetingSession(selectedMeeting.id);
      const updated = data.meeting;
      setSelectedMeeting(updated);
      setMeetings((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setActiveTab('summary');
    } catch (err) {
      setError(err.message || 'Could not generate AI summary.');
    } finally {
      setIsProcessingSummary(false);
    }
  };

  const statusBadge = (status) => {
    if (status === 'live') return { variant: 'emerald', label: 'LIVE' };
    if (status === 'completed') return { variant: 'brand', label: 'Held / Completed' };
    return { variant: 'amber', label: 'Scheduled' };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={onBack}>
          Back to Options
        </Button>

        <div className="flex flex-wrap items-center gap-2">
          {['all', 'completed', 'live', 'scheduled'].map((filter) => (
            <button
              key={filter}
              type="button"
              onClick={() => setStatusFilter(filter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                statusFilter === filter
                  ? 'bg-brand-600 text-white'
                  : 'bg-surface-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {filter === 'completed' ? 'Held / Completed' : filter}
            </button>
          ))}
          <Button size="sm" variant="ghost" icon={RefreshCw} onClick={loadHistory}>
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Meetings List */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search title, room code, or participant..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl glass-input text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
          </form>

          <Card
            title={`Meetings (${meetings.length})`}
            subtitle="Select a meeting to view held time & transcript"
            icon={History}
          >
            {isLoading ? (
              <p className="text-sm text-slate-400 py-8 text-center">Loading meetings...</p>
            ) : meetings.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-300">No meetings recorded yet</p>
                <p className="text-xs text-slate-400">
                  Start or schedule a meeting to record its held time and transcript.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {meetings.map((m) => {
                  const badge = statusBadge(m.status);
                  const isSelected = selectedMeeting?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMeeting(m)}
                      className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-brand-600/15 border-brand-500/50 shadow-md'
                          : 'bg-surface-900/70 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <Badge variant={badge.variant} size="sm" dot={m.status === 'live'}>
                          {badge.label}
                        </Badge>
                        <span className="font-mono text-[11px] text-brand-300">{m.roomCode}</span>
                      </div>

                      <h4 className="text-sm font-bold text-white truncate">{m.title}</h4>

                      <div className="flex items-center gap-1.5 text-xs text-brand-300 mt-1.5">
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{formatHeldWindow(m)}</span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-400 mt-2">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {m.actualAttendees?.length || 0} present / {m.absentAttendees?.length || 0} absent
                        </span>
                        <span>{m.transcriptEntries?.length || 0} transcript lines</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right: Selected Meeting Detail (Held Time, Transcript, Attendance, Summary) */}
        <div className="lg:col-span-7">
          {!selectedMeeting ? (
            <Card className="h-full flex items-center justify-center py-16">
              <div className="text-center space-y-2">
                <FileText className="w-10 h-10 text-slate-600 mx-auto" />
                <p className="text-sm text-slate-400">
                  Select a meeting from the list to inspect its held time, attendance, and transcript.
                </p>
              </div>
            </Card>
          ) : (
            <Card>
              {/* Detail Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-800">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={statusBadge(selectedMeeting.status).variant}
                      size="sm"
                      dot={selectedMeeting.status === 'live'}
                    >
                      {statusBadge(selectedMeeting.status).label}
                    </Badge>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-surface-900 border border-slate-700 text-brand-300">
                      {selectedMeeting.roomCode}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      {selectedMeeting.projectId}
                    </span>
                  </div>
                  <h2 className="text-xl font-bold text-white">{selectedMeeting.title}</h2>
                  <p className="text-xs font-medium text-emerald-300 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 shrink-0" />
                    {formatHeldWindow(selectedMeeting)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedMeeting.status !== 'completed' && (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={LogIn}
                      onClick={() => onJoinRoom(selectedMeeting.roomCode)}
                    >
                      Enter Live Room
                    </Button>
                  )}
                  {selectedMeeting.intelligenceResult && (
                    <Button
                      size="sm"
                      variant="primary"
                      icon={ArrowRight}
                      onClick={() => onOpenResults(selectedMeeting.intelligenceResult)}
                    >
                      Full AI Report
                    </Button>
                  )}
                </div>
              </div>

              {/* Tabs */}
              <div className="flex items-center gap-2 border-b border-slate-800 py-3">
                {[
                  { id: 'transcript', label: 'Transcript' },
                  { id: 'attendance', label: 'Attendance & Held Log' },
                  { id: 'summary', label: 'AI Summary' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === tab.id
                        ? 'bg-brand-600/20 text-brand-300 border border-brand-500/40'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Tab Content */}
              <div className="pt-5">
                {activeTab === 'transcript' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-400">
                        {selectedMeeting.transcriptEntries?.length || 0} recorded speaker segments
                      </span>
                      {selectedMeeting.transcriptText && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={copiedTranscript ? Check : Copy}
                          onClick={handleCopyTranscript}
                        >
                          {copiedTranscript ? 'Copied' : 'Copy Transcript'}
                        </Button>
                      )}
                    </div>

                    {(selectedMeeting.transcriptEntries || []).length > 0 ? (
                      <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
                        {selectedMeeting.transcriptEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="p-3 rounded-xl bg-surface-900/70 border border-slate-800 space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-bold text-brand-300">{entry.speaker}</span>
                              <span className="text-slate-500">
                                {formatShortTime(entry.timestamp)} · {entry.source}
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-relaxed">{entry.text}</p>
                          </div>
                        ))}
                      </div>
                    ) : selectedMeeting.transcriptText ? (
                      <pre className="p-4 rounded-xl bg-surface-900/70 border border-slate-800 text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
                        {selectedMeeting.transcriptText}
                      </pre>
                    ) : (
                      <div className="py-10 text-center text-xs text-slate-400">
                        No transcript lines were recorded for this meeting.
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'attendance' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-xl bg-surface-900/70 border border-slate-800 text-xs">
                        <div className="text-slate-400">Started At</div>
                        <div className="text-sm font-bold text-white mt-0.5">
                          {selectedMeeting.startedAt
                            ? new Date(selectedMeeting.startedAt).toLocaleString()
                            : 'Not started yet'}
                        </div>
                      </div>
                      <div className="p-3.5 rounded-xl bg-surface-900/70 border border-slate-800 text-xs">
                        <div className="text-slate-400">Ended At</div>
                        <div className="text-sm font-bold text-white mt-0.5">
                          {selectedMeeting.endedAt
                            ? new Date(selectedMeeting.endedAt).toLocaleString()
                            : selectedMeeting.status === 'live'
                              ? 'Still in progress'
                              : 'Not ended'}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <UserCheck className="w-4 h-4" />
                          Present ({selectedMeeting.actualAttendees?.length || 0})
                        </div>
                        {(selectedMeeting.participantEvents || [])
                          .filter((p) => p.status === 'present')
                          .map((p) => (
                            <div
                              key={p.name}
                              className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs"
                            >
                              <div className="font-semibold text-white">{p.name}</div>
                              <div className="text-[11px] text-slate-400">
                                Joined {formatShortTime(p.joinedAt)}
                                {p.leftAt ? ` · Left ${formatShortTime(p.leftAt)}` : ''}
                              </div>
                            </div>
                          ))}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                          <UserX className="w-4 h-4" />
                          Absent ({selectedMeeting.absentAttendees?.length || 0})
                        </div>
                        {(selectedMeeting.absentAttendees || []).length === 0 ? (
                          <p className="text-xs text-slate-400">100% attendance achieved.</p>
                        ) : (
                          selectedMeeting.absentAttendees.map((name) => (
                            <div
                              key={name}
                              className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-200 font-medium"
                            >
                              {name}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'summary' && (
                  <div className="space-y-4">
                    {selectedMeeting.intelligenceResult ? (
                      <div className="space-y-4">
                        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300 mb-1.5">
                            <CheckCircle2 className="w-4 h-4" />
                            Executive Summary
                          </div>
                          <p className="text-sm text-slate-200 leading-relaxed">
                            {selectedMeeting.intelligenceResult.meetingSummary || 'Summary generated.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-3 gap-3 text-center">
                          <div className="p-3 rounded-xl bg-surface-900/70 border border-slate-800">
                            <div className="text-lg font-bold text-white">
                              {selectedMeeting.intelligenceResult.tasks?.length || 0}
                            </div>
                            <div className="text-[11px] text-slate-400">Tasks</div>
                          </div>
                          <div className="p-3 rounded-xl bg-surface-900/70 border border-slate-800">
                            <div className="text-lg font-bold text-white">
                              {selectedMeeting.intelligenceResult.decisions?.length || 0}
                            </div>
                            <div className="text-[11px] text-slate-400">Decisions</div>
                          </div>
                          <div className="p-3 rounded-xl bg-surface-900/70 border border-slate-800">
                            <div className="text-lg font-bold text-white">
                              {selectedMeeting.intelligenceResult.emailDeliveries?.length || 0}
                            </div>
                            <div className="text-[11px] text-slate-400">Emails Sent</div>
                          </div>
                        </div>

                        <Button
                          variant="primary"
                          className="w-full"
                          icon={ArrowRight}
                          onClick={() => onOpenResults(selectedMeeting.intelligenceResult)}
                        >
                          Open Complete Intelligence &amp; Jira Report
                        </Button>
                      </div>
                    ) : (
                      <div className="py-8 text-center space-y-3">
                        {selectedMeeting.processingError && (
                          <Alert variant="warning">
                            Previous summary attempt failed: {selectedMeeting.processingError}
                          </Alert>
                        )}
                        <p className="text-sm text-slate-300">
                          No AI summary has been generated for this meeting yet.
                        </p>
                        <Button
                          variant="primary"
                          icon={Sparkles}
                          loading={isProcessingSummary}
                          onClick={handleGenerateSummary}
                          disabled={!selectedMeeting.transcriptText}
                        >
                          Generate AI Summary &amp; Notify Absentees
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
