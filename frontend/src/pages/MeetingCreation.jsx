import React, { useState } from 'react';
import {
  Calendar,
  FileText,
  Users,
  CheckCircle2,
  Mail,
  AlertCircle,
  FileSpreadsheet,
  Send,
  Loader2,
  Sparkles,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import { processMeeting } from '../services/api';

const SAMPLE_TRANSCRIPTS = {
  akhilSecurity: {
    title: 'Security Architecture - Token Rotation & Auth Migration',
    projectId: 'project-meetmind-security',
    category: 'Security & Auth',
    badge: 'RSA-256 & JWT',
    description: 'Vikram & Priya discuss token migration; Akhil assigned JWT rotation & Redis blacklisting by Sep 18.',
    transcript:
      "Vikram Singh: Let's review the security milestone and JWT token rotation migration.\nPriya Reddy: My frontend authentication middleware is blocked until the new token refresh endpoints are implemented.\nVikram Singh: Akhil Sharma will lead the backend implementation for JWT rotation and Redis token blacklisting by Friday, September 18.\nPriya Reddy: Akhil is absent today, but this task is on the critical path. We also decided to adopt RSA-256 for signing tokens.\nVikram Singh: I will document the API contract so Akhil can start immediately once he reviews the meeting brief.",
    expected: ['Akhil Sharma', 'Priya Reddy', 'Vikram Singh'],
    actual: ['Priya Reddy', 'Vikram Singh'],
  },
  akhilDbBlocker: {
    title: 'Database Migration & Redis Cache Architecture',
    projectId: 'project-meetmind-data',
    category: 'Critical Blocker',
    badge: 'LRU Cache & Latency',
    description: 'Priya search components blocked on Redis cache; Akhil assigned cache worker by Sep 24.',
    transcript:
      "Vikram Singh: Welcome everyone. Let's discuss the database migration and high-traffic Redis caching layer for the upcoming quarter.\nPriya Reddy: My frontend search and autocomplete components are completely blocked until the new Redis caching layer and indexing endpoints are deployed.\nVikram Singh: Akhil Sharma will own building the Redis cluster connection pool and cache invalidation worker by Thursday, September 24.\nPriya Reddy: Akhil is absent today, but this is a critical prerequisite. Without his cache worker, our p99 query latency will breach SLAs.\nVikram Singh: We also decided to adopt LRU key eviction across all cache nodes. Akhil must review the Redis config draft before deploying.",
    expected: ['Akhil Sharma', 'Priya Reddy', 'Vikram Singh'],
    actual: ['Priya Reddy', 'Vikram Singh'],
  },
  akhilHotfix: {
    title: 'Production Hotfix Triage - Payment Webhook Leak',
    projectId: 'project-meetmind-payments',
    category: 'Urgent Bug Triage',
    badge: 'Sev-2 & Distributed Lock',
    description: 'Stripe duplicate payment bug; team pauses non-critical deployments; Akhil assigned hotfix by Sep 15.',
    transcript:
      "Elena Rodriguez: Team, we received an urgent Sev-2 alert regarding duplicate webhook retries on Stripe payments during network timeouts.\nRahul Mehta: The root cause is missing distributed locks on transaction rows when multiple webhook callbacks hit simultaneously.\nElena Rodriguez: Akhil Sharma is absent today, but as the lead backend engineer, he will implement the distributed row locking and webhook idempotency handler by Tuesday, September 15.\nRahul Mehta: I will prepare the mock webhook replay test suite so Akhil can validate the fix immediately.\nElena Rodriguez: We agreed to pause all non-critical feature deployments until Akhil's hotfix passes regression and lands in staging.",
    expected: ['Akhil Sharma', 'Elena Rodriguez', 'Rahul Mehta'],
    actual: ['Elena Rodriguez', 'Rahul Mehta'],
  },
  akhilBreakingApi: {
    title: 'API Gateway Contract - GraphQL Federation Migration',
    projectId: 'project-meetmind-core',
    category: 'Contract Change',
    badge: 'Breaking API & Mobile',
    description: 'Legacy REST deprecated on Oct 1st; Mobile team dependent on Akhil exposing GraphQL resolver by Sep 30.',
    transcript:
      "Vikram Singh: Today we are reviewing the contract change from legacy REST routes to GraphQL federated schema for user profiles.\nNeha Gupta: Our mobile application team needs the new GraphQL schema resolvers. If the legacy REST endpoints are deprecated prematurely, mobile v2.1 will fail.\nVikram Singh: We decided to deprecate all legacy REST endpoints on October 1st and mandate Apollo Federation for user profiles.\nNeha Gupta: Akhil Sharma is absent today, but he must build the GraphQL user federation resolver and schema mapping by Wednesday, September 30.\nVikram Singh: I will publish the GraphQL schema draft so Akhil can implement the resolver without delay.",
    expected: ['Akhil Sharma', 'Vikram Singh', 'Neha Gupta'],
    actual: ['Vikram Singh', 'Neha Gupta'],
  },
  akhilScopeCut: {
    title: 'Sprint Scope Revision - Early Investor Demo',
    projectId: 'project-meetmind-launch',
    category: 'Scope Reduction',
    badge: 'Target Pulled In',
    description: 'Demo moved up to Sep 18; SMS dropped; Akhil redirected from SMS to email delivery queue by Sep 16.',
    transcript:
      "Elena Rodriguez: Executive leadership moved our investor demo forward by one full week to Friday, September 18.\nRahul Mehta: That cuts our available sprint time significantly. We cannot finish both SMS notifications and email delivery.\nElena Rodriguez: We agreed to cut SMS gateway integration and in-app alerts from this sprint milestone, and only ship core email delivery.\nRahul Mehta: Akhil Sharma is absent today, but he was scheduled to build the SMS service. With this decision, Akhil should drop SMS entirely and focus on the email delivery queue by Wednesday, September 16.\nElena Rodriguez: I will update the Jira sprint backlog so Akhil's sprint commitments reflect this scope change.",
    expected: ['Akhil Sharma', 'Elena Rodriguez', 'Rahul Mehta'],
    actual: ['Elena Rodriguez', 'Rahul Mehta'],
  },
  akhilAbsent: {
    title: 'Security Architecture - Token Rotation & Auth Migration',
    projectId: 'project-meetmind-security',
    transcript:
      "Vikram Singh: Let's review the security milestone and JWT token rotation migration.\nPriya Reddy: My frontend authentication middleware is blocked until the new token refresh endpoints are implemented.\nVikram Singh: Akhil Sharma will lead the backend implementation for JWT rotation and Redis token blacklisting by Friday, September 18.\nPriya Reddy: Akhil is absent today, but this task is on the critical path. We also decided to adopt RSA-256 for signing tokens.\nVikram Singh: I will document the API contract so Akhil can start immediately once he reviews the meeting brief.",
    expected: ['Akhil Sharma', 'Priya Reddy', 'Vikram Singh'],
    actual: ['Priya Reddy', 'Vikram Singh'],
  },
  payment: {
    title: 'Payment Platform Sprint Meeting',
    projectId: 'project-payment-v1',
    category: 'Standard Sprint',
    description: 'Rahul builds payment API; Stripe adopted; release delayed.',
    transcript:
      "Rahul Sharma: I will build the payment gateway API by Friday, September 18.\nPriya Reddy: My frontend checkout integration is blocked until Rahul exposes the payment endpoints.\nRahul Sharma: We agreed to adopt Stripe for payment processing and delay the release to Wednesday, September 23.\nPriya Reddy: Arjun is absent today, but this release delay directly affects his client roadmap and sprint delivery milestones. Arjun needs to update the stakeholder timeline.",
    expected: ['Rahul Sharma', 'Priya Reddy', 'Arjun Kumar'],
    actual: ['Rahul Sharma', 'Priya Reddy'],
  },
  authDelay: {
    title: 'Authentication Status and Release Risk Review',
    projectId: 'project-meetmind-alpha',
    category: 'Release Risk',
    description: 'Auth delayed to Sep 11; release postponed to Sep 23.',
    transcript:
      "Elena Rodriguez: Let's review authentication and the September 18 release target.\nRahul Sharma: Authentication is still incomplete. Token refresh is working, but session middleware needs another two days. My revised deadline is Friday, September 11.\nPriya Reddy: My frontend integration remains blocked by missing authentication endpoints. I can begin as soon as Rahul finishes.\nOmar Khan: The delay leaves less time for regression testing, so this is a release risk.\nElena Rodriguez: We are delaying the release to Wednesday, September 23. The authentication dependency remains the critical path.",
    expected: ['Rahul Sharma', 'Priya Reddy', 'Elena Rodriguez', 'Omar Khan', 'Arjun Kumar'],
    actual: ['Rahul Sharma', 'Priya Reddy', 'Elena Rodriguez', 'Omar Khan'],
  },
  authComplete: {
    title: 'Authentication Completion and Regression Handoff',
    projectId: 'project-meetmind-alpha',
    category: 'Hand-off',
    description: 'Authentication merged; frontend unblocked; regression handoff.',
    transcript:
      'Rahul Sharma: Authentication is complete. All JWT endpoints and session middlewares are merged.\nPriya Reddy: I have unblocked frontend login integration. I will finish by Monday.\nOmar Khan: QA regression testing will begin immediately after frontend integration.\nElena Rodriguez: The release date remains September 23.',
    expected: ['Rahul Sharma', 'Priya Reddy', 'Omar Khan', 'Arjun Kumar'],
    actual: ['Rahul Sharma', 'Priya Reddy', 'Omar Khan'],
  },
};

export default function MeetingCreation({
  company,
  employees = [],
  onMeetingProcessed,
  onNavigate,
}) {
  const [activePreset, setActivePreset] = useState('akhilSecurity');
  const [title, setTitle] = useState(SAMPLE_TRANSCRIPTS.akhilSecurity.title);
  const [projectId, setProjectId] = useState(SAMPLE_TRANSCRIPTS.akhilSecurity.projectId);
  const [expectedAttendees, setExpectedAttendees] = useState(SAMPLE_TRANSCRIPTS.akhilSecurity.expected);
  const [actualAttendees, setActualAttendees] = useState(SAMPLE_TRANSCRIPTS.akhilSecurity.actual);
  const [transcript, setTranscript] = useState(SAMPLE_TRANSCRIPTS.akhilSecurity.transcript);

  // Status & Response States
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorState, setErrorState] = useState(null);
  const [resultState, setResultState] = useState(null);

  // Absentee Calculation
  const actualSet = new Set(actualAttendees.map((a) => a.toLowerCase().trim()));
  const absentees = expectedAttendees.filter((name) => !actualSet.has(name.toLowerCase().trim()));

  const handleToggleExpected = (name) => {
    if (expectedAttendees.includes(name)) {
      setExpectedAttendees(expectedAttendees.filter((n) => n !== name));
      setActualAttendees(actualAttendees.filter((n) => n !== name));
    } else {
      setExpectedAttendees([...expectedAttendees, name]);
      setActualAttendees([...actualAttendees, name]);
    }
  };

  const handleToggleActual = (name) => {
    if (!expectedAttendees.includes(name)) return;
    if (actualAttendees.includes(name)) {
      setActualAttendees(actualAttendees.filter((n) => n !== name));
    } else {
      setActualAttendees([...actualAttendees, name]);
    }
  };

  const handleLoadSample = (key) => {
    const sample = SAMPLE_TRANSCRIPTS[key];
    if (!sample) return;
    setActivePreset(key);
    setTitle(sample.title);
    setProjectId(sample.projectId);
    setTranscript(sample.transcript);
    setExpectedAttendees(sample.expected);
    setActualAttendees(sample.actual);
    setErrorState(null);
    setResultState(null);
  };

  const handleProcessMeeting = async (e) => {
    e.preventDefault();
    if (isProcessing) return;
    setErrorState(null);
    setResultState(null);

    // 1. Validation
    if (!title.trim()) {
      setErrorState('Validation error: Meeting title is required.');
      return;
    }
    if (!projectId.trim()) {
      setErrorState('Validation error: Project ID is required.');
      return;
    }
    if (expectedAttendees.length === 0) {
      setErrorState('Validation error: Please select at least one expected attendee.');
      return;
    }

    // Verify actual attendees are all within expected attendees
    const expectedSet = new Set(expectedAttendees.map((n) => n.toLowerCase().trim()));
    const invalidActual = actualAttendees.filter((n) => !expectedSet.has(n.toLowerCase().trim()));
    if (invalidActual.length > 0) {
      setErrorState(`Validation error: Actual attendee "${invalidActual[0]}" is not in the expected attendees list.`);
      return;
    }

    if (!transcript.trim()) {
      setErrorState('Validation error: Meeting transcript cannot be empty.');
      return;
    }

    // Build employees payload: ensure all expected attendees are present in employees array
    const rosterEmployees = employees.map((e) => {
      if (e.name.toLowerCase().includes('akhil') && (!e.email || e.email.includes('acme.com'))) {
        return { ...e, email: 'akhil35177@gmail.com' };
      }
      return e;
    });

    for (const attendeeName of expectedAttendees) {
      if (!rosterEmployees.some((e) => e.name.toLowerCase() === attendeeName.toLowerCase())) {
        const isAkhil = attendeeName.toLowerCase().includes('akhil');
        const email = isAkhil ? 'akhil35177@gmail.com' : `${attendeeName.toLowerCase().replace(/[^a-z0-9]+/g, '')}@acme.com`;
        rosterEmployees.push({
          name: attendeeName,
          email,
          role: isAkhil ? 'Lead Backend Engineer' : 'Team Member',
        });
      }
    }

    const payload = {
      company: {
        name: company?.name || 'Acme Technologies',
      },
      employees: rosterEmployees,
      meeting: {
        title: title.trim(),
        projectId: projectId.trim(),
        expectedAttendees: expectedAttendees,
        actualAttendees: actualAttendees,
        transcript: transcript.trim(),
      },
    };

    setIsProcessing(true);

    try {
      const response = await processMeeting(payload);
      setResultState(response);
      if (onMeetingProcessed) {
        onMeetingProcessed(response);
      }
      if (onNavigate) {
        onNavigate('results');
      }
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('fetch failed')) {
        setErrorState('Network error: Unable to connect to backend server at http://localhost:3000. Please ensure the backend is running.');
      } else {
        setErrorState(msg || 'Failed to process meeting via Phase 12 API.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Indeterminate Processing Overlay (truthful stage reporting) */}
      {isProcessing && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-card rounded-2xl p-6 md:p-8 max-w-md w-full text-center border border-brand-500/30 shadow-2xl bg-surface-900/95 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-brand-500/15 border border-brand-500/30 flex items-center justify-center text-brand-400 mx-auto">
              <Loader2 className="w-7 h-7 animate-spin" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white tracking-tight">
                Processing Meeting Intelligence
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Communicating with backend API (<code className="text-brand-300">POST /api/meetings/process</code>). Executing intelligence analysis, dependency graphing, Jira sync, and absentee email automation.
              </p>
            </div>
            <div className="text-[11px] text-slate-400 bg-surface-950/60 p-2.5 rounded-lg border border-slate-800">
              Note: Processing stages will be rendered based strictly on verified backend execution upon response.
            </div>
          </div>
        </div>
      )}
      {/* Sample Transcript Quick Selectors */}
      <div className="space-y-3.5 p-4 rounded-xl bg-surface-900/80 border border-slate-800 text-xs shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-200 font-semibold">
            <Sparkles className="w-4 h-4 text-brand-400" />
            <span>Akhil Sharma Absentee Scenarios (Auto-sends to <code className="text-brand-300 font-mono">akhil35177@gmail.com</code>):</span>
          </div>
          <span className="text-[10px] text-brand-400 bg-brand-500/10 px-2 py-0.5 rounded-full border border-brand-500/20 font-medium">
            5 Test Cases
          </span>
        </div>

        {/* 5 Akhil Sharma Absentee Test Cases */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
          {[
            { key: 'akhilSecurity', label: '1. Token & Security', badge: 'RSA-256' },
            { key: 'akhilDbBlocker', label: '2. DB & Redis Cache', badge: 'Blocker' },
            { key: 'akhilHotfix', label: '3. Sev-2 Webhook Fix', badge: 'Hotfix' },
            { key: 'akhilBreakingApi', label: '4. GraphQL Gateway', badge: 'Breaking' },
            { key: 'akhilScopeCut', label: '5. Sprint Scope Cut', badge: 'Deadline' },
          ].map((item) => {
            const isSelected = activePreset === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleLoadSample(item.key)}
                className={`flex flex-col items-start text-left p-2.5 rounded-lg border transition-all ${
                  isSelected
                    ? 'bg-brand-600/25 border-brand-500 text-white shadow-md shadow-brand-900/30 ring-1 ring-brand-500/40'
                    : 'bg-surface-950/60 border-slate-800 hover:border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="font-semibold text-xs truncate">{item.label}</span>
                  <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                    isSelected ? 'bg-brand-500 text-white' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {item.badge}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 mt-1 line-clamp-1">
                  {SAMPLE_TRANSCRIPTS[item.key]?.badge || SAMPLE_TRANSCRIPTS[item.key]?.title}
                </span>
              </button>
            );
          })}
        </div>

        {/* Standard Multi-speaker Scenarios */}
        <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 font-medium">Other Team Scenarios:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'payment', label: 'Payment Platform (Sprint)' },
              { key: 'authDelay', label: 'Auth Delay (Release Risk)' },
              { key: 'authComplete', label: 'Auth Complete (Resolved)' },
            ].map((item) => (
              <Button
                key={item.key}
                variant={activePreset === item.key ? 'primary' : 'outline'}
                size="sm"
                onClick={() => handleLoadSample(item.key)}
                className="text-xs py-1 px-2.5"
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {errorState && (
        <Alert variant="error" title="Processing Error" onClose={() => setErrorState(null)}>
          {errorState}
        </Alert>
      )}

      {/* Success Banner */}
      {resultState && (
        <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-100 space-y-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <div>
                <h4 className="font-bold text-base text-white">
                  Meeting Processed Successfully!
                </h4>
                <p className="text-xs text-emerald-300">
                  {resultState.title} (ID: {resultState.meetingId})
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setResultState(null);
                handleLoadSample('payment');
              }}
            >
              Reset Form
            </Button>
          </div>

          <p className="text-xs text-slate-300 leading-relaxed bg-surface-950/60 p-3 rounded-lg border border-slate-800">
            <strong>AI Summary:</strong> {resultState.meetingSummary || 'Intelligence extracted and persisted.'}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2 rounded bg-surface-950/40 border border-slate-800/80">
              <span className="text-slate-400 block text-[10px]">TASKS</span>
              <span className="font-bold text-slate-100">{resultState.tasks?.length || 0} extracted</span>
            </div>
            <div className="p-2 rounded bg-surface-950/40 border border-slate-800/80">
              <span className="text-slate-400 block text-[10px]">DECISIONS</span>
              <span className="font-bold text-slate-100">{resultState.decisions?.length || 0} logged</span>
            </div>
            <div className="p-2 rounded bg-surface-950/40 border border-slate-800/80">
              <span className="text-slate-400 block text-[10px]">ABSENTEES</span>
              <span className="font-bold text-rose-300">{resultState.absentUsers?.length || 0} detected</span>
            </div>
            <div className="p-2 rounded bg-surface-950/40 border border-slate-800/80">
              <span className="text-slate-400 block text-[10px]">EMAIL DELIVERY</span>
              <span className="font-bold text-emerald-300">{resultState.emailDeliveries?.length || 0} sent</span>
            </div>
          </div>

          {resultState.emailDeliveries?.length > 0 && (
            <div className="pt-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-1.5">
                Automated Email Dispatch Status:
              </span>
              <div className="space-y-1">
                {resultState.emailDeliveries.map((delivery, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-300">
                    <Mail className="w-3.5 h-3.5 text-brand-400" />
                    <span className="font-mono text-[11px]">{delivery.recipient}</span>
                    <Badge variant={delivery.status === 'sent' ? 'emerald' : 'rose'} size="sm">
                      {delivery.status}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Creation Form */}
      <form onSubmit={handleProcessMeeting} className="space-y-6">
        <Card
          title="Meeting Metadata"
          subtitle="Define session identifier and target project"
          icon={Calendar}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input
              label="Meeting Title"
              id="meeting-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Payment Platform Sprint Meeting"
              required
              disabled={isProcessing}
            />

            <Input
              label="Project Identifier"
              id="project-id"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="e.g. project-payment-v1"
              required
              disabled={isProcessing}
              helperText="Determines active project context in MongoDB & Jira"
            />
          </div>
        </Card>

        {/* Attendee Selection & Absentee Detection */}
        <Card
          title="Attendance & Absentee Detection"
          subtitle="Select expected participants and mark actual attendance"
          icon={Users}
          action={
            <div className="text-xs">
              <span className="text-slate-400">Absent: </span>
              <strong className={absentees.length > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {absentees.length} {absentees.length === 1 ? 'employee' : 'employees'}
              </strong>
            </div>
          }
        >
          <div className="space-y-5">
            {/* 1. Expected Attendees */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                1. Expected Attendees ({expectedAttendees.length})
              </label>
              <div className="flex flex-wrap gap-2">
                {employees.map((emp) => {
                  const isSelected = expectedAttendees.includes(emp.name);
                  return (
                    <button
                      key={emp.email}
                      type="button"
                      onClick={() => handleToggleExpected(emp.name)}
                      disabled={isProcessing}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-brand-600/20 text-brand-200 border-brand-500/40 shadow-sm'
                          : 'bg-surface-900/60 text-slate-400 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {isSelected ? '✓ ' : '+ '}
                      {emp.name} <span className="opacity-60 text-[10px]">({emp.role})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. Actual Attendance Toggles */}
            <div className="pt-3 border-t border-slate-800/80">
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                2. Actual Attendance (Click to toggle Present / Absent)
              </label>
              {expectedAttendees.length === 0 ? (
                <p className="text-xs text-slate-400 italic">No expected attendees selected.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {expectedAttendees.map((name) => {
                    const isPresent = actualAttendees.includes(name);
                    return (
                      <div
                        key={name}
                        onClick={() => !isProcessing && handleToggleActual(name)}
                        className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                          isPresent
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/15'
                            : 'bg-rose-500/10 border-rose-500/30 text-rose-200 hover:bg-rose-500/15'
                        }`}
                      >
                        <span className="text-xs font-semibold truncate">{name}</span>
                        <Badge variant={isPresent ? 'emerald' : 'rose'} size="sm">
                          {isPresent ? 'Present' : 'Absent (Email)'}
                        </Badge>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Transcript Input */}
        <Card
          title="Meeting Transcript"
          subtitle="Verbatim dialogue between participants"
          icon={FileText}
        >
          <div>
            <textarea
              id="meeting-transcript"
              aria-label="Meeting Transcript"
              rows={8}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Speaker Name: Dialogue text..."
              required
              disabled={isProcessing}
              className="glass-input w-full rounded-xl text-xs md:text-sm p-3.5 font-mono leading-relaxed placeholder:text-slate-600 focus:ring-2 focus:ring-brand-500/20"
            />
            <p className="text-xs text-slate-400 mt-1.5 flex items-center justify-between">
              <span>Lines formatted as &quot;Speaker: text&quot; are automatically attributed to attendees.</span>
              <span className="font-mono text-[11px]">{transcript.length} characters</span>
            </p>
          </div>
        </Card>

        {/* Action Button */}
        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-slate-400">
            {absentees.length > 0 && (
              <span className="flex items-center gap-1.5 text-amber-400 font-medium">
                <Mail className="w-3.5 h-3.5" />
                {absentees.length} absentee {absentees.length === 1 ? 'brief' : 'briefs'} will be prepared &amp; dispatched
              </span>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            variant="primary"
            icon={isProcessing ? undefined : Send}
            loading={isProcessing}
            disabled={isProcessing}
            className="w-full sm:w-auto min-w-[220px]"
          >
            {isProcessing ? 'Processing Meeting...' : 'Process Meeting'}
          </Button>
        </div>
      </form>
    </div>
  );
}
