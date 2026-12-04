import React from 'react';
import {
  Users,
  Calendar,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Send,
  GitPullRequest,
  Zap,
  Sparkles,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';

export default function Dashboard({
  company,
  employees = [],
  meetingsProcessedCount = 0,
  lastProcessedMeeting,
  onNavigate,
}) {
  const pipelineStages = [
    { name: 'Meeting Ingestion', desc: 'Transcript segment parsing & attendee matching' },
    { name: 'Meeting Intelligence', desc: 'Gemini task, decision, deadline & risk extraction' },
    { name: 'Structured Project State', desc: 'MongoDB task mapping & state reconciliation' },
    { name: 'Semantic Memory', desc: 'Qdrant vector embeddings for speaker memory' },
    { name: 'Jira Synchronization', desc: 'Automated Jira issue search, creation & dry-run' },
    { name: 'Dependency Intelligence', desc: 'Deterministic graph traversal & blocker detection' },
    { name: 'Personalization Agent', desc: 'Custom briefing tailored per participant role' },
    { name: 'Email Automation', desc: 'Instant absentee delivery with Jira references' },
  ];

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl glass-card p-6 md:p-8 border border-brand-500/20 bg-gradient-to-r from-surface-900 via-surface-900 to-brand-950/40">
        <div className="relative z-10 max-w-2xl">
          <Badge variant="brand" size="sm" className="mb-3">
            Enterprise AI Pipeline
          </Badge>
          <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
            Meeting Intelligence &amp; Project Orchestration
          </h1>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Turn unstructured meeting transcripts into structured Jira tasks, deterministic dependency graphs, and tailored email briefings for absent team members.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button
              variant="primary"
              icon={Calendar}
              onClick={() => onNavigate('new-meeting')}
            >
              Process New Meeting
            </Button>
            <Button
              variant="outline"
              icon={Users}
              onClick={() => onNavigate('company')}
            >
              Configure Team ({employees.length})
            </Button>
          </div>
        </div>

        {/* Decorative background glow */}
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-gradient-to-l from-brand-600/10 via-brand-500/5 to-transparent pointer-events-none" />
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card hover className="relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase text-slate-400">
              Active Organization
            </span>
            <div className="w-8 h-8 rounded-lg bg-brand-500/10 text-brand-400 flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold text-white truncate">
            {company?.name || 'Acme Technologies'}
          </div>
          <p className="text-xs text-slate-400 mt-1">Configured workspace</p>
        </Card>

        <Card hover className="relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase text-slate-400">
              Team Directory
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold text-white">
            {employees.length} Members
          </div>
          <p className="text-xs text-slate-400 mt-1">Eligible meeting attendees</p>
        </Card>

        <Card hover className="relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase text-slate-400">
              Meetings Ingested
            </span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="text-xl font-bold text-white">
            {meetingsProcessedCount} Processed
          </div>
          <p className="text-xs text-slate-400 mt-1">Session traces recorded</p>
        </Card>

        <Card hover className="relative overflow-hidden">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase text-slate-400">
              Jira Sync Mode
            </span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
              <GitPullRequest className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xl font-bold text-white">Dry-Run</span>
            <Badge variant="amber" size="sm">Safe</Badge>
          </div>
          <p className="text-xs text-slate-400 mt-1">Project key: SCRUM</p>
        </Card>
      </div>

      {/* Two Column Layout: Pipeline Overview & Last Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Automated Pipeline Architecture */}
        <div className="lg:col-span-2">
          <Card
            title="End-to-End Intelligence Pipeline"
            subtitle="Automated workflow executing on every meeting transcript"
            icon={Zap}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2">
              {pipelineStages.map((stage, idx) => (
                <div
                  key={stage.name}
                  className="p-3 rounded-lg bg-surface-900/60 border border-slate-800/80 hover:border-slate-700 transition-colors"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <span className="w-5 h-5 rounded-full bg-brand-500/15 text-brand-300 flex items-center justify-center text-[10px] font-mono">
                      {idx + 1}
                    </span>
                    <span>{stage.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 pl-7 leading-relaxed">
                    {stage.desc}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Right Column: Latest Status & Quick Guide */}
        <div>
          <Card
            title="System Readiness"
            subtitle="Service connectivity status"
            icon={ShieldCheck}
          >
            <div className="space-y-3 mt-1">
              <div className="flex items-center justify-between text-xs py-2 border-b border-slate-800/60">
                <span className="text-slate-300">FastAPI AI Service</span>
                <Badge variant="emerald" size="sm" dot>Available</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-2 border-b border-slate-800/60">
                <span className="text-slate-300">Gemini LLM Provider</span>
                <Badge variant="emerald" size="sm" dot>Gemini 2.5</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-2 border-b border-slate-800/60">
                <span className="text-slate-300">Qdrant Semantic Memory</span>
                <Badge variant="cyan" size="sm" dot>Active</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-2 border-b border-slate-800/60">
                <span className="text-slate-300">Mailtrap SMTP Dispatcher</span>
                <Badge variant="brand" size="sm" dot>Configured</Badge>
              </div>
              <div className="flex items-center justify-between text-xs py-2">
                <span className="text-slate-300">Jira Integration</span>
                <Badge variant="amber" size="sm" dot>Dry-Run Active</Badge>
              </div>
            </div>

            {lastProcessedMeeting && (
              <div className="mt-5 pt-4 border-t border-slate-800 space-y-2.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-slate-400 block mb-1">
                    Last Processed Meeting
                  </span>
                  <h4 className="text-xs font-bold text-slate-200 truncate">
                    {lastProcessedMeeting.title}
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Tasks: {lastProcessedMeeting.tasks?.length || 0} | Absentees: {lastProcessedMeeting.absentUsers?.length || 0}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full text-xs"
                  onClick={() => onNavigate('results')}
                >
                  View Session Results
                </Button>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
