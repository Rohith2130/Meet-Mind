import React from 'react';
import {
  Home,
  Video,
  LogIn,
  History,
  LayoutDashboard,
  Building2,
  FileText,
  BrainCircuit,
  Sparkles,
  GitBranch,
  FileCheck,
  Radio,
} from 'lucide-react';

export default function Sidebar({
  currentView,
  onNavigate,
  companyName = 'MeetMind',
  hasActiveResult = false,
  hasActiveRoom = false,
}) {
  const navItems = [
    {
      id: 'home',
      label: 'Workspace Home',
      icon: Home,
      description: 'Start, join, or view history',
    },
    {
      id: 'start-meeting',
      label: 'Start a Meeting',
      icon: Video,
      description: 'Host live or schedule room',
    },
    {
      id: 'join-meeting',
      label: 'Join a Meeting',
      icon: LogIn,
      description: 'Attend with code or room list',
    },
    {
      id: 'history',
      label: 'History & Transcripts',
      icon: History,
      description: 'Held times & full transcripts',
    },
    ...(hasActiveRoom
      ? [
          {
            id: 'meeting-room',
            label: 'Active Live Room',
            icon: Radio,
            description: 'Return to ongoing meeting',
          },
        ]
      : []),
    {
      id: 'company',
      label: 'Company & Team',
      icon: Building2,
      description: 'Organization & attendee roster',
    },
    {
      id: 'new-meeting',
      label: 'Transcript Processor',
      icon: FileText,
      description: 'Manual transcript intelligence',
    },
    {
      id: 'dashboard',
      label: 'Pipeline Overview',
      icon: LayoutDashboard,
      description: 'System metrics & architecture',
    },
    ...(hasActiveResult
      ? [
          {
            id: 'results',
            label: 'Session Results',
            icon: FileCheck,
            description: 'Extracted insights & Jira sync',
          },
        ]
      : []),
  ];

  return (
    <aside className="w-64 shrink-0 glass-card border-r border-slate-800/80 min-h-screen flex flex-col justify-between p-4 bg-surface-950/90 z-20">
      <div>
        {/* Brand Logo */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="w-full flex items-center gap-3 px-3 py-3 mb-6 border-b border-slate-800/80 text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-brand-600 to-indigo-400 p-0.5 shadow-lg shadow-brand-600/30 flex items-center justify-center shrink-0">
            <div className="w-full h-full bg-surface-950 rounded-[10px] flex items-center justify-center">
              <BrainCircuit className="w-5 h-5 text-brand-400" />
            </div>
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight leading-none">
              MeetMind
            </h1>
            <span className="text-[10px] font-semibold text-brand-400 uppercase tracking-wider">
              Client &amp; AI v2.0
            </span>
          </div>
        </button>

        {/* Navigation Section */}
        <div className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Main Menu
        </div>
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-sm font-medium transition-all duration-150 group cursor-pointer ${
                  isActive
                    ? 'bg-brand-600/20 text-brand-300 border border-brand-500/30 shadow-md shadow-brand-600/10'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon
                  className={`w-5 h-5 shrink-0 transition-colors ${
                    isActive ? 'text-brand-400' : 'text-slate-400 group-hover:text-slate-300'
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{item.label}</div>
                  <div className="text-[11px] text-slate-400 truncate opacity-80">
                    {item.description}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Info Card */}
      <div className="p-3.5 rounded-xl bg-surface-900/60 border border-slate-800 text-xs">
        <div className="flex items-center gap-2 text-brand-400 font-semibold mb-1.5">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>Active Context</span>
        </div>
        <p className="text-slate-400 text-[11px] truncate mb-2">
          Org: <strong className="text-slate-200">{companyName}</strong>
        </p>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <GitBranch className="w-3.5 h-3.5" />
          <span>Live Rooms &amp; Pipeline</span>
        </div>
      </div>
    </aside>
  );
}
