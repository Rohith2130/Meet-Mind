import React, { useEffect, useState } from 'react';
import { RefreshCw, Video, LogOut } from 'lucide-react';
import Button from '../common/Button';
import Badge from '../common/Badge';
import { checkBackendHealth } from '../../services/api';
import { getInitials } from '../../utils/meetingTime';

export default function Header({ currentView, onNavigate, currentUser, onSignOut }) {
  const [healthStatus, setHealthStatus] = useState({ status: 'checking' });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const titles = {
    home: {
      title: 'Meeting Workspace',
      subtitle: 'Start a live meeting, join with a room code, or review held meeting transcripts',
    },
    'start-meeting': {
      title: 'Start a Meeting',
      subtitle: 'Configure participants and launch a live client meeting room',
    },
    'join-meeting': {
      title: 'Join a Meeting',
      subtitle: 'Enter a room code or select an active meeting to attend live',
    },
    'meeting-room': {
      title: 'Live Meeting Room',
      subtitle: 'Real-time attendance, live captions, and speaker-tagged transcript capture',
    },
    history: {
      title: 'Meeting History & Transcripts',
      subtitle: 'Held meeting time windows, attendance records, and AI summaries',
    },
    dashboard: {
      title: 'Pipeline Overview',
      subtitle: 'Overview of meeting intelligence & project orchestration',
    },
    company: {
      title: 'Company & Team Setup',
      subtitle: 'Manage organization profile and participant roster',
    },
    'new-meeting': {
      title: 'Transcript Processor',
      subtitle: 'Ingest an existing transcript, extract intelligence, and notify absentees',
    },
    results: {
      title: 'Session Intelligence Results',
      subtitle: 'Pipeline execution trace, extracted items & delivery status',
    },
  };

  const currentInfo = titles[currentView] || titles.home;

  const refreshHealth = async () => {
    setIsRefreshing(true);
    const result = await checkBackendHealth();
    setHealthStatus(result);
    setIsRefreshing(false);
  };

  useEffect(() => {
    refreshHealth();
    const timer = setInterval(refreshHealth, 30000);
    return () => clearInterval(timer);
  }, []);

  const isOnline = healthStatus?.status === 'ok';

  return (
    <header className="h-20 border-b border-slate-800/80 px-6 md:px-8 flex items-center justify-between glass-card bg-surface-950/70 shrink-0 gap-4">
      <div className="min-w-0">
        <h2 className="text-xl font-bold text-slate-100 tracking-tight truncate">
          {currentInfo.title}
        </h2>
        <p className="text-xs text-slate-400 mt-0.5 truncate">{currentInfo.subtitle}</p>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {/* Live Backend Connection Indicator */}
        <div
          className="hidden sm:flex items-center gap-1.5 cursor-pointer select-none"
          onClick={refreshHealth}
          title="Click to re-check API connectivity"
        >
          <Badge
            variant={isOnline ? 'emerald' : healthStatus?.status === 'checking' ? 'amber' : 'rose'}
            dot
            size="md"
          >
            {isOnline ? 'API Connected' : healthStatus?.status === 'checking' ? 'Checking...' : 'Backend Offline'}
          </Badge>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              refreshHealth();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-200 rounded-md hover:bg-slate-800 transition-colors cursor-pointer"
            title="Refresh backend status"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-brand-400' : ''}`} />
          </button>
        </div>

        {currentView !== 'start-meeting' && currentView !== 'meeting-room' && (
          <Button
            size="sm"
            variant="primary"
            icon={Video}
            onClick={() => onNavigate('start-meeting')}
          >
            Start Meeting
          </Button>
        )}

        {currentUser && (
          <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
            <div className="w-8 h-8 rounded-full bg-brand-600/25 border border-brand-500/40 text-brand-200 font-bold text-xs flex items-center justify-center">
              {getInitials(currentUser.name)}
            </div>
            <div className="hidden md:block text-left leading-tight">
              <div className="text-xs font-semibold text-white">{currentUser.name}</div>
              <div className="text-[10px] text-slate-400">{currentUser.role}</div>
            </div>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                title="Switch user / Sign out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
