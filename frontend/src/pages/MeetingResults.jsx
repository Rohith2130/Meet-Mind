import React, { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  AlertTriangle,
  Calendar,
  FileText,
  ListTodo,
  Users,
  Mail,
  GitPullRequest,
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  ExternalLink,
  GitBranch,
  ArrowDown,
  Clock,
  UserCheck,
  UserX,
  Layers,
  Flame,
} from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import { formatHeldWindow } from '../utils/meetingTime';

/**
 * Dynamically evaluate pipeline execution stages strictly from backend trace
 */
export function computeStageChecklist(result) {
  if (!result) return [];

  const trace = result.pipelineTrace || {};
  const stages = trace.stages || {};
  const jira = result.jiraResults || {};
  const emails = result.emailDeliveries || [];
  const absentees = result.absentUsers || result.attendeeInformation?.absentAttendees || [];

  return [
    {
      id: 'ingestion',
      name: 'Meeting Ingestion & Validation',
      status: result.meetingId ? 'success' : 'failed',
      message: result.meetingId
        ? `Meeting ID verified: ${result.meetingId}`
        : 'Failed to parse meeting payload or validation error',
    },
    {
      id: 'analysis',
      name: 'Meeting Intelligence Analysis',
      status: result.meetingSummary || (result.tasks && result.tasks.length > 0) ? 'success' : 'failed',
      message: result.meetingSummary || (result.tasks && result.tasks.length > 0)
        ? `Extracted ${result.tasks?.length || 0} tasks, ${result.decisions?.length || 0} decisions, ${result.risks?.length || 0} risks`
        : 'Analysis output empty or failed',
    },
    {
      id: 'projectState',
      name: 'Project State Context Persistence',
      status: result.projectStateChanges ? 'success' : 'neutral',
      message: result.projectStateChanges
        ? `Project state updated with ${result.projectStateChanges?.activeTasks?.length || 0} active tasks in MongoDB`
        : 'No project state changes recorded',
    },
    {
      id: 'memory',
      name: 'Semantic Memory Storage (Qdrant)',
      status: stages['6_store_semantic_memory']?.storedChunkCount > 0 ? 'success' : 'neutral',
      message: stages['6_store_semantic_memory']?.storedChunkCount > 0
        ? `${stages['6_store_semantic_memory'].storedChunkCount} speaker chunks embedded & saved to vector memory`
        : 'Vector memory synchronization skipped or offline',
    },
    {
      id: 'jira',
      name: 'Jira Issue Synchronization',
      status: (jira.error || jira.status === 'failed')
        ? 'failed'
        : (jira.taskMappings && Object.keys(jira.taskMappings).length > 0) || jira.dryRun !== undefined
          ? 'success'
          : 'neutral',
      message: (jira.error || jira.status === 'failed')
        ? `Jira synchronization failed: ${jira.error || 'API communication error'}`
        : jira.dryRun
          ? `Dry-Run: ${jira.createdIssues?.length || 0} created, ${jira.updatedIssues?.length || 0} updated (${Object.keys(jira.taskMappings || {}).length} task mappings)`
          : `Live Sync: ${jira.createdIssues?.length || 0} created, ${jira.updatedIssues?.length || 0} updated`,
    },
    {
      id: 'dependencies',
      name: 'Deterministic Dependency Intelligence',
      status: Array.isArray(result.dependencies) ? 'success' : 'neutral',
      message: result.dependencies && result.dependencies.length > 0
        ? `${result.dependencies.length} task dependencies tracked in deterministic graph`
        : 'No task dependencies identified in transcript',
    },
    {
      id: 'personalization',
      name: 'Personalization Agent Briefings',
      status: result.personalizedSummaries && result.personalizedSummaries.length > 0 ? 'success' : 'neutral',
      message: result.personalizedSummaries && result.personalizedSummaries.length > 0
        ? `Generated ${result.personalizedSummaries.length} tailored briefings for participants`
        : 'No personalized briefings generated',
    },
    {
      id: 'email',
      name: 'Absentee Email Automation',
      status: (function () {
        if (emails.some((e) => e.status === 'failed')) return 'failed';
        if (emails.length > 0 && emails.every((e) => e.status === 'sent')) return 'success';
        if (absentees.length === 0) return 'neutral';
        return 'neutral';
      })(),
      message: (function () {
        const failedEmails = emails.filter((e) => e.status === 'failed');
        if (failedEmails.length > 0) {
          return `Email delivery failed for ${failedEmails
            .map((f) => f.recipient + (f.error ? `: ${f.error}` : ''))
            .join(', ')}`;
        }
        if (emails.length > 0) {
          return `Delivered ${emails.length} personalized briefing email(s) via SMTP`;
        }
        if (absentees.length === 0) {
          return 'No absentees detected — all expected attendees were present';
        }
        return 'No absentee briefing emails dispatched';
      })(),
    },
  ];
}

/**
 * Construct linear dependency chains from list of dependencies for visual flowchart display
 */
export function buildDependencyChains(dependencies = []) {
  if (!dependencies || dependencies.length === 0) return [];

  // Normalize entries
  const edges = dependencies.map((d) => ({
    blocking: d.blocking_task || d.blockingTask || d.blockingPrerequisite,
    blocked: d.blocked_task || d.blockedTask || d.dependentTask,
  })).filter((e) => Boolean(e.blocking && e.blocked));

  if (edges.length === 0) return [];

  // Build adjacency
  const nextMap = new Map();
  const incomingCount = new Map();

  for (const { blocking, blocked } of edges) {
    if (!nextMap.has(blocking)) nextMap.set(blocking, []);
    nextMap.get(blocking).push(blocked);
    incomingCount.set(blocked, (incomingCount.get(blocked) || 0) + 1);
    if (!incomingCount.has(blocking)) incomingCount.set(blocking, 0);
  }

  // Find root nodes (in-degree 0)
  const roots = Array.from(incomingCount.keys()).filter((k) => incomingCount.get(k) === 0);
  const chains = [];

  function traverse(current, currentPath, visited) {
    if (visited.has(current)) {
      chains.push([...currentPath]);
      return;
    }
    visited.add(current);
    const nexts = nextMap.get(current) || [];
    if (nexts.length === 0) {
      chains.push([...currentPath]);
    } else {
      for (const nxt of nexts) {
        traverse(nxt, [...currentPath, nxt], new Set(visited));
      }
    }
  }

  for (const root of roots) {
    traverse(root, [root], new Set());
  }

  // If no root (e.g. cycle), just render pairs
  if (chains.length === 0) {
    return edges.map((e) => [e.blocking, e.blocked]);
  }

  return chains;
}

/**
 * Format date string into human-readable representation
 */
function formatMeetingDate(dateStr) {
  if (!dateStr) return 'Not recorded';
  try {
    const d = new Date(dateStr);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

export default function MeetingResults({ result, onNavigate }) {
  const [expandedAbsentee, setExpandedAbsentee] = useState(null);

  if (!result) {
    return (
      <div className="text-center py-16 px-4">
        <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-slate-100">No Meeting Processed Yet</h3>
        <p className="text-xs text-slate-400 mt-1 mb-5">
          Submit a meeting transcript from the creation page to view intelligence results.
        </p>
        <Button variant="primary" onClick={() => onNavigate('new-meeting')}>
          Go to Meeting Creation
        </Button>
      </div>
    );
  }

  // Parse result components
  const checklist = computeStageChecklist(result);
  const hasFailures = checklist.some((item) => item.status === 'failed');

  const tasks = result.tasks || [];
  const decisions = result.decisions || [];
  const dependencies = result.dependencies || [];
  const risks = [
    ...(result.risks || []),
    ...(result.projectImpact?.risks || []),
  ];

  const attendeeInfo = result.attendeeInformation || {};
  const expectedAttendees = attendeeInfo.expectedAttendees || [];
  const actualAttendees = attendeeInfo.actualAttendees || [];
  const absentAttendees = attendeeInfo.absentAttendees || (result.absentUsers || []).map((u) => u.name);

  const absentUsers = result.absentUsers || [];
  const personalizedSummaries = result.personalizedSummaries || [];
  const emailDeliveries = result.emailDeliveries || [];
  const jira = result.jiraResults || {};

  const projectImpact = result.projectImpact || {};
  const blockedTasks = projectImpact.blockedTasks || [];
  const unblockedTasks = projectImpact.unblockedTasks || [];
  const affectedTasks = projectImpact.affectedTasks || [];

  // Consolidate deadline and release changes
  const rawChanges = [
    ...(result.changes || []),
    ...(result.deadlines || []),
    ...personalizedSummaries.flatMap((s) => s.deadlineChanges || []),
  ];

  // De-duplicate changes by subject/field and deadline/value
  const changes = [];
  const seenChangeKeys = new Set();
  for (const c of rawChanges) {
    const key = (c.subject || c.field || '') + '|' + (c.newDeadline || c.deadline || c.current_value || '');
    if (key && !seenChangeKeys.has(key)) {
      seenChangeKeys.add(key);
      changes.push(c);
    }
  }

  // Extract visual dependency chains
  const dependencyChains = buildDependencyChains(dependencies);

  // Extract structured Jira actions
  const isJiraDryRun = jira.dryRun !== false;
  const jiraActions = [];
  if (jira.createdIssues && jira.createdIssues.length > 0) {
    for (const issue of jira.createdIssues) {
      jiraActions.push({ type: 'created', key: issue.key, text: `${issue.key} created` });
      if (issue.assignee) {
        jiraActions.push({
          type: 'assigned',
          key: issue.key,
          text: `${issue.key} assigned to ${issue.assignee}`,
        });
      }
    }
  }
  if (jira.updatedIssues && jira.updatedIssues.length > 0) {
    for (const issue of jira.updatedIssues) {
      jiraActions.push({ type: 'updated', key: issue.key, text: `${issue.key} updated` });
      if (issue.assignee) {
        jiraActions.push({
          type: 'assigned',
          key: issue.key,
          text: `${issue.key} assigned to ${issue.assignee}`,
        });
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Meeting Information Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <Badge variant="brand" size="sm">
              Session Results Dashboard
            </Badge>
            <span className="text-xs text-slate-400">
              Project: <strong className="text-slate-200">{result.projectId}</strong>
            </span>
            <span className="text-slate-600">•</span>
            <span className="text-xs text-slate-400 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-brand-400" />
              <span>Date: <strong className="text-slate-200">{formatMeetingDate(result.date)}</strong></span>
            </span>
          </div>

          <h1 className="text-2xl font-bold text-white tracking-tight">
            {result.title}
          </h1>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
            <span>Meeting ID: <span className="font-mono text-brand-300">{result.meetingId}</span></span>
            {result.roomCode && (
              <>
                <span>•</span>
                <span>Room: <span className="font-mono text-brand-300">{result.roomCode}</span></span>
              </>
            )}
            {result.startedAt && result.endedAt && (
              <>
                <span>•</span>
                <span className="text-emerald-300 font-medium">
                  {formatHeldWindow({
                    status: 'completed',
                    startedAt: result.startedAt,
                    endedAt: result.endedAt,
                    durationSeconds: result.durationSeconds,
                  })}
                </span>
              </>
            )}
            {result.company?.name && (
              <>
                <span>•</span>
                <span>Company: <strong className="text-slate-200">{result.company.name}</strong></span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            icon={ArrowLeft}
            onClick={() => onNavigate('new-meeting')}
          >
            New Meeting
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onNavigate('dashboard')}
          >
            Dashboard
          </Button>
        </div>
      </div>

      {/* Partial Failure Warning Banner if applicable */}
      {hasFailures && (
        <Alert variant="warning" title="Partial Pipeline Warning">
          Some stages encountered issues during execution. Completed stages were successfully recorded and are displayed below.
        </Alert>
      )}

      {/* Pipeline Health Verification Checklist */}
      <Card
        title="Pipeline Execution & Stage Health"
        subtitle="Verification checklist based strictly on actual backend response data"
        icon={ShieldCheck}
        action={
          <Badge variant={hasFailures ? 'amber' : 'emerald'} dot size="sm">
            {hasFailures ? 'Partial Completion' : 'All Stages Succeeded'}
          </Badge>
        }
      >
        <div className="space-y-2 mt-1">
          {checklist.map((item) => {
            const isSuccess = item.status === 'success';
            const isFailed = item.status === 'failed';
            const isNeutral = item.status === 'neutral';

            return (
              <div
                key={item.id}
                className={`p-2.5 rounded-xl border transition-all flex items-start justify-between gap-3 text-xs ${
                  isFailed
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                    : isSuccess
                    ? 'bg-surface-900/60 border-slate-800/80 hover:border-slate-700 text-slate-200'
                    : 'bg-surface-900/30 border-slate-800/50 text-slate-400'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="mt-0.5 shrink-0">
                    {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {isFailed && <XCircle className="w-4 h-4 text-rose-400" />}
                    {isNeutral && <MinusCircle className="w-4 h-4 text-slate-500" />}
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-100 flex items-center gap-2">
                      <span>{item.name}</span>
                      {isFailed && <Badge variant="rose" size="sm">Failed</Badge>}
                    </div>
                    <p className={`text-[11px] mt-0.5 leading-relaxed ${isFailed ? 'text-rose-300 font-medium' : 'text-slate-400'}`}>
                      {item.message}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <span className={`text-[11px] font-mono uppercase font-bold ${
                    isSuccess ? 'text-emerald-400' : isFailed ? 'text-rose-400' : 'text-slate-500'
                  }`}>
                    {isSuccess ? '✓ Completed' : isFailed ? '✕ Error' : '— Inactive'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 2. Meeting Summary */}
      <Card
        title="Meeting Summary"
        subtitle="Synthesized intelligence narrative extracted from transcript"
        icon={FileText}
      >
        <div className="p-4 rounded-xl bg-surface-950/60 border border-slate-800 text-sm text-slate-200 leading-relaxed font-normal">
          {result.meetingSummary || 'No summary was generated by the meeting intelligence agent.'}
        </div>
      </Card>

      {/* 9. Attendance Overview */}
      <Card
        title="Attendance Overview"
        subtitle="Expected vs actual participant attendance and absentee breakdown"
        icon={Users}
      >
        <div className="space-y-4">
          {/* Attendance Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-surface-950/60 border border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                Expected
              </span>
              <span className="text-2xl font-bold text-slate-100 mt-1 block" data-testid="attendance-expected">
                {expectedAttendees.length}
              </span>
              <span className="text-[11px] text-slate-400 mt-0.5 block">Total roster invited</span>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Present
                </span>
                <UserCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <span className="text-2xl font-bold text-emerald-200 mt-1 block" data-testid="attendance-present">
                {actualAttendees.length}
              </span>
              <span className="text-[11px] text-emerald-400/80 mt-0.5 block">Attended meeting</span>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                  Absent
                </span>
                <UserX className="w-4 h-4 text-rose-400" />
              </div>
              <span className="text-2xl font-bold text-rose-200 mt-1 block" data-testid="attendance-absent">
                {absentAttendees.length}
              </span>
              <span className="text-[11px] text-rose-400/80 mt-0.5 block">Requires briefing</span>
            </div>
          </div>

          {/* Attendee Lists */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {/* Present Attendees */}
            <div className="p-3.5 rounded-xl bg-surface-900/40 border border-slate-800">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5 mb-2.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Present Attendees ({actualAttendees.length})</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {actualAttendees.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">None</span>
                ) : (
                  actualAttendees.map((name, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-200 border border-emerald-500/20 text-xs font-medium"
                    >
                      <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                      {name}
                    </span>
                  ))
                )}
              </div>
            </div>

            {/* Absent Employees */}
            <div className="p-3.5 rounded-xl bg-surface-900/40 border border-slate-800">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5 mb-2.5">
                <UserX className="w-3.5 h-3.5 text-rose-400" />
                <span>Absent Employees ({absentAttendees.length})</span>
              </span>
              <div className="flex flex-wrap gap-2">
                {absentAttendees.length === 0 ? (
                  <span className="text-xs text-slate-400 italic">All expected attendees were present</span>
                ) : (
                  absentAttendees.map((name, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-200 border border-rose-500/30 text-xs font-semibold"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                      {name}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* 3. Action Items & Extracted Tasks */}
      <Card
        title={`Action Items (${tasks.length})`}
        subtitle="Extracted tasks, owners, deadlines, and linked Jira tickets"
        icon={ListTodo}
      >
        {tasks.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-4">No tasks were extracted from this session.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider bg-surface-950/40">
                  <th className="py-2.5 px-3">Task</th>
                  <th className="py-2.5 px-3">Owner</th>
                  <th className="py-2.5 px-3">Deadline</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Jira Issue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {tasks.map((task, idx) => {
                  const jiraKey = (jira.taskMappings && jira.taskMappings[task.title]) || task.jiraKey || null;
                  return (
                    <tr key={idx} className="hover:bg-surface-900/40 transition-colors">
                      <td className="py-3 px-3 font-semibold text-slate-100 max-w-xs">
                        <div>{task.title}</div>
                        {task.description && task.description !== task.title && (
                          <div className="text-[11px] text-slate-400 font-normal mt-0.5 line-clamp-2">
                            {task.description}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        <span className="font-medium">{task.assignee || 'Unassigned'}</span>
                      </td>
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        {task.deadline ? (
                          <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                            <Clock className="w-3 h-3 text-amber-400" />
                            {task.deadline}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <Badge variant={task.status === 'done' ? 'emerald' : task.status === 'in_progress' ? 'amber' : 'brand'} size="sm">
                          {task.status || 'todo'}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {jiraKey ? (
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] bg-brand-500/20 text-brand-300 px-2 py-0.5 rounded border border-brand-500/40 font-bold">
                            <ExternalLink className="w-2.5 h-2.5" />
                            {jiraKey}
                          </span>
                        ) : (
                          <span className="text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* 4. Decisions & 6. Risks Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 4. Decisions */}
        <Card
          title={`Decisions Confirmed (${decisions.length})`}
          subtitle="Agreed resolutions and strategic directives"
          icon={CheckCircle2}
        >
          {decisions.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-3">No explicit decisions recorded.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {decisions.map((dec, i) => {
                const text = typeof dec === 'object' ? dec.summary || JSON.stringify(dec) : dec;
                const speaker = typeof dec === 'object' && dec.evidence?.speaker;
                return (
                  <li
                    key={i}
                    className="p-3 rounded-xl bg-surface-950/60 border border-slate-800/80 flex items-start gap-2.5"
                  >
                    <span className="text-brand-400 font-bold mt-0.5">•</span>
                    <div className="flex-1">
                      <span className="text-slate-200 leading-relaxed">{text}</span>
                      {speaker && (
                        <div className="text-[10px] text-slate-400 mt-1 font-medium">
                          Confirmed by: <strong className="text-slate-300">{speaker}</strong>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* 6. Risks */}
        <Card
          title={`Identified Risks (${risks.length})`}
          subtitle="Schedule bottlenecks and critical path risks"
          icon={AlertTriangle}
        >
          {risks.length === 0 ? (
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>No project risks or delays flagged for this session.</span>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              {risks.map((risk, idx) => {
                const desc = typeof risk === 'object' ? risk.description || JSON.stringify(risk) : risk;
                const severity = risk.severity || 'medium';
                return (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="font-semibold text-white">Risk #{idx + 1}</span>
                      </div>
                      <Badge variant={severity === 'high' ? 'rose' : 'amber'} size="sm">
                        {severity.toUpperCase()} SEVERITY
                      </Badge>
                    </div>
                    <p className="text-xs text-amber-100 leading-relaxed font-normal">
                      {desc}
                    </p>
                    {risk.blockingTask && (
                      <div className="text-[10px] text-amber-300/80 font-mono">
                        Blocking: {risk.blockingTask}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* 5. Dependencies (Visual Representation) */}
      <Card
        title={`Dependency Intelligence (${dependencies.length})`}
        subtitle="Visual representation of prerequisite relationships and blocker flows"
        icon={GitBranch}
      >
        {dependencies.length === 0 ? (
          <p className="text-xs text-slate-400 italic py-3">No task dependencies identified in transcript.</p>
        ) : (
          <div className="space-y-5">
            {/* Visual Flow Chains */}
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-3">
                Visual Workflow & Critical Path:
              </span>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {dependencyChains.map((chain, chainIdx) => (
                  <div
                    key={chainIdx}
                    className="p-4 rounded-xl bg-surface-950/60 border border-slate-800 space-y-3"
                  >
                    <div className="text-[10px] font-mono uppercase text-brand-400 font-bold tracking-wider mb-1">
                      Path #{chainIdx + 1}
                    </div>

                    <div className="space-y-2">
                      {chain.map((taskTitle, stepIdx) => (
                        <React.Fragment key={stepIdx}>
                          <div className="p-3 rounded-lg bg-surface-900 border border-slate-700/80 flex items-center justify-between gap-2 shadow-sm">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-brand-500/20 text-brand-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                                {stepIdx + 1}
                              </span>
                              <span className="text-xs font-semibold text-slate-100 truncate">
                                {taskTitle}
                              </span>
                            </div>
                            {stepIdx === 0 && (
                              <Badge variant="amber" size="sm">Prerequisite</Badge>
                            )}
                            {stepIdx > 0 && (
                              <Badge variant="rose" size="sm">Blocked</Badge>
                            )}
                          </div>

                          {stepIdx < chain.length - 1 && (
                            <div className="flex items-center justify-center text-slate-400 py-0.5">
                              <ArrowDown className="w-4 h-4 text-brand-400 animate-bounce" />
                            </div>
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Structured Table */}
            <div className="pt-3 border-t border-slate-800/80">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2">
                All Dependency Pairs:
              </span>
              <div className="space-y-1.5 text-xs">
                {dependencies.map((dep, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-surface-950/40 border border-slate-800/80 flex flex-wrap items-center gap-2"
                  >
                    <span className="text-rose-300 font-medium">{dep.blocked_task || dep.blockedTask}</span>
                    <span className="text-slate-400">is blocked by</span>
                    <span className="text-slate-100 font-semibold">{dep.blocking_task || dep.blockingTask}</span>
                    {dep.source_type && (
                      <Badge variant="slate" size="sm">{dep.source_type}</Badge>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* 7. Project Impact (Phase 9 Results) */}
      <Card
        title="Project Impact & State Transitions"
        subtitle="Blocked, unblocked, affected tasks, and confirmed release deadline changes (Phase 9 Intelligence)"
        icon={GitPullRequest}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Blocked Tasks */}
          <div className="p-3.5 rounded-xl bg-surface-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                Blocked Tasks ({blockedTasks.length})
              </span>
              <span className="w-2 h-2 rounded-full bg-rose-400" />
            </div>
            {blockedTasks.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No blocked tasks.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {blockedTasks.map((t, idx) => (
                  <div key={idx} className="p-2 rounded bg-rose-500/10 border border-rose-500/20 text-rose-200">
                    <div className="font-semibold">{t.title}</div>
                    {t.assignee && <div className="text-[10px] text-slate-400">Assignee: {t.assignee}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Unblocked Tasks */}
          <div className="p-3.5 rounded-xl bg-surface-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Unblocked Tasks ({unblockedTasks.length})
              </span>
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            </div>
            {unblockedTasks.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No unblocked transitions.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {unblockedTasks.map((t, idx) => (
                  <div key={idx} className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-200 font-medium">
                    {t.title || t}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Affected Tasks */}
          <div className="p-3.5 rounded-xl bg-surface-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                Affected Tasks ({affectedTasks.length})
              </span>
              <span className="w-2 h-2 rounded-full bg-amber-400" />
            </div>
            {affectedTasks.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No indirect impact.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {affectedTasks.map((t, idx) => (
                  <div key={idx} className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-200">
                    <div className="font-semibold">{t.title}</div>
                    <div className="text-[10px] text-slate-400">
                      Impact: {t.impactType || 'schedule'} (depth {t.depth || 1})
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Release & Deadline Changes */}
          <div className="p-3.5 rounded-xl bg-surface-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-300">
                Deadline Changes ({changes.length})
              </span>
              <span className="w-2 h-2 rounded-full bg-brand-400" />
            </div>
            {changes.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No changed deadlines.</p>
            ) : (
              <div className="space-y-1.5 text-xs">
                {changes.map((c, idx) => (
                  <div key={idx} className="p-2 rounded bg-brand-500/10 border border-brand-500/20 text-brand-200">
                    <div className="font-semibold">{c.subject || c.field}</div>
                    <div className="text-[10px] text-amber-300 font-bold">
                      → {c.newDeadline || c.deadline || c.current_value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* 8. Jira Issue Synchronization */}
      <Card
        title="Jira Issue Synchronization"
        subtitle="Automated ticket creation, updates, and assignee mapping"
        icon={ExternalLink}
        action={
          <Badge variant={isJiraDryRun ? 'amber' : 'emerald'} dot size="sm">
            {isJiraDryRun ? 'DRY RUN — SIMULATED MODE' : 'LIVE JIRA SYNCHRONIZATION'}
          </Badge>
        }
      >
        <div className="space-y-4">
          {/* Action Log matching prompt examples */}
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2.5">
              Jira Action Trace:
            </span>

            {jiraActions.length === 0 ? (
              <div className="p-3 rounded-lg bg-surface-950/60 border border-slate-800 text-xs text-slate-400 italic">
                No Jira modifications executed for this meeting.
              </div>
            ) : (
              <div className="space-y-1.5 text-xs font-mono">
                {jiraActions.map((action, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-surface-950/60 border border-slate-800/80 flex items-center gap-2 text-slate-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="font-semibold">{action.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Task Mappings Table */}
          {jira.taskMappings && Object.keys(jira.taskMappings).length > 0 && (
            <div className="pt-3 border-t border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block mb-2">
                MongoDB ↔ Jira Issue Mappings:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
                {Object.entries(jira.taskMappings).map(([taskTitle, key]) => (
                  <div
                    key={taskTitle}
                    className="p-2.5 rounded-lg bg-surface-900/60 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-slate-300 font-medium">{taskTitle}</span>
                    <span className="font-mono text-[11px] bg-brand-500/20 text-brand-300 px-1.5 py-0.5 rounded font-bold shrink-0">
                      {key}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* 10. Personalized Absentee Summary & 11. Email Status */}
      <Card
        title={`Personalized Absentee Summaries & Email Delivery (${absentUsers.length || absentAttendees.length})`}
        subtitle="Individualized briefs and verified dispatch receipts for employees absent from this meeting"
        icon={Mail}
      >
        {(absentUsers.length === 0 && absentAttendees.length === 0) ? (
          <div className="text-center py-8 text-xs text-slate-400">
            <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2 opacity-80" />
            <p className="font-semibold text-slate-300">All Expected Attendees Attended</p>
            <p className="text-[11px] mt-0.5">No absentee briefing emails were required for this session.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {(absentUsers.length > 0 ? absentUsers : absentAttendees.map((name) => ({ name }))).map((user, i) => {
              const delivery = emailDeliveries.find(
                (d) => d.recipient?.toLowerCase() === (user.email || '').toLowerCase()
              ) || null;

              const summaryObj = personalizedSummaries.find(
                (s) => s.userId === user.userId || s.userId?.includes(user.name?.toLowerCase().replace(/\s+/g, '-'))
              );

              const isExpanded = expandedAbsentee === user.name;
              const deliverySent = delivery?.status === 'sent';
              const deliveryFailed = delivery?.status === 'failed';

              return (
                <div
                  key={i}
                  className="p-4 rounded-xl bg-surface-900/60 border border-slate-800 space-y-3.5"
                >
                  {/* Absentee Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-full bg-rose-500/15 text-rose-300 flex items-center justify-center font-bold text-sm">
                        {user.name.charAt(0)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-100">{user.name}</span>
                          <Badge variant="rose" size="sm">ABSENT</Badge>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-400 mt-0.5">
                          <span>{user.role || 'Team Member'}</span>
                          <span>•</span>
                          <span className="font-mono text-[11px]">{user.email || `${user.name.toLowerCase().replace(/\s+/g, '')}@acme.com`}</span>
                        </div>
                      </div>
                    </div>

                    {/* Email Status Verification Checklist */}
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Summary Generated Status */}
                      <Badge variant={summaryObj ? 'emerald' : 'slate'} size="sm">
                        {summaryObj ? '✓ Summary generated' : '— No summary'}
                      </Badge>

                      {/* Email Delivery Status (Strict Truthfulness) */}
                      <Badge
                        variant={deliverySent ? 'emerald' : deliveryFailed ? 'rose' : 'amber'}
                        size="sm"
                        dot
                      >
                        {deliverySent ? '✓ Email sent' : deliveryFailed ? '✕ Email failed' : '— Not dispatched'}
                      </Badge>

                      {summaryObj && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setExpandedAbsentee(isExpanded ? null : user.name)}
                        >
                          {isExpanded ? (
                            <><span>Hide Brief</span><ChevronUp className="w-3.5 h-3.5" /></>
                          ) : (
                            <><span>View Brief</span><ChevronDown className="w-3.5 h-3.5" /></>
                          )}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Delivery Error Message if failed */}
                  {delivery?.error && (
                    <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                      <strong>Delivery Error:</strong> {delivery.error}
                    </div>
                  )}

                  {/* Detailed Briefing Accordion */}
                  {isExpanded && summaryObj && (
                    <div className="pt-3 border-t border-slate-800/80 text-xs space-y-3.5 bg-surface-950/40 p-3.5 rounded-xl">
                      {/* Personalized Summary Narrative */}
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] tracking-wider block mb-1">
                          Personalized Narrative Sent:
                        </span>
                        <p className="text-slate-200 leading-relaxed font-normal bg-surface-900/60 p-3 rounded-lg border border-slate-800">
                          {summaryObj.summary}
                        </p>
                      </div>

                      {/* Relevant Tasks */}
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] tracking-wider block mb-1.5">
                          Relevant Tasks Assigned ({summaryObj.actionItems?.length || 0}):
                        </span>
                        {(!summaryObj.actionItems || summaryObj.actionItems.length === 0) ? (
                          <p className="text-slate-400 italic">No specific tasks assigned in this session.</p>
                        ) : (
                          <div className="space-y-1">
                            {summaryObj.actionItems.map((item, idx) => (
                              <div
                                key={idx}
                                className="p-2 rounded bg-surface-900 border border-slate-800 flex items-center justify-between text-slate-200"
                              >
                                <span>{item.title}</span>
                                {item.deadline && (
                                  <span className="text-amber-300 text-[11px] font-medium">Due: {item.deadline}</span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Relevant Decisions */}
                      <div>
                        <span className="text-slate-400 font-semibold uppercase text-[10px] tracking-wider block mb-1.5">
                          Relevant Decisions Impacting Work:
                        </span>
                        {(!summaryObj.relevantDecisions || summaryObj.relevantDecisions.length === 0) ? (
                          <p className="text-slate-400 italic">No individual decision directives.</p>
                        ) : (
                          <ul className="list-disc pl-4 space-y-1 text-slate-300">
                            {summaryObj.relevantDecisions.map((dec, idx) => (
                              <li key={idx}>{dec}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      {/* Relevant Changes */}
                      {summaryObj.deadlineChanges && summaryObj.deadlineChanges.length > 0 && (
                        <div>
                          <span className="text-slate-400 font-semibold uppercase text-[10px] tracking-wider block mb-1.5">
                            Relevant Deadline & Release Changes:
                          </span>
                          <div className="space-y-1">
                            {summaryObj.deadlineChanges.map((change, idx) => (
                              <div
                                key={idx}
                                className="p-2 rounded bg-brand-500/10 border border-brand-500/20 text-brand-200 flex items-center justify-between"
                              >
                                <span>{change.subject}</span>
                                <span className="font-bold text-amber-300">New Deadline: {change.newDeadline}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
