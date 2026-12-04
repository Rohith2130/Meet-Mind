export function formatDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;

  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m ${String(rem).padStart(2, '0')}s`;
  }
  if (mins > 0) {
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  }
  return `${rem}s`;
}

export function formatShortTime(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatShortDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatHeldWindow(meeting) {
  if (!meeting) return 'Time not recorded';
  const { status, startedAt, endedAt, scheduledAt, durationSeconds } = meeting;

  if (status === 'completed' && startedAt && endedAt) {
    const duration = durationSeconds ?? Math.max(0, Math.round((new Date(endedAt) - new Date(startedAt)) / 1000));
    return `Held ${formatShortDate(startedAt)} · ${formatShortTime(startedAt)} – ${formatShortTime(endedAt)} (${formatDuration(duration)})`;
  }

  if (status === 'live' && startedAt) {
    return `Live since ${formatShortDate(startedAt)} · ${formatShortTime(startedAt)}`;
  }

  if (scheduledAt) {
    return `Scheduled for ${formatShortDate(scheduledAt)} · ${formatShortTime(scheduledAt)}`;
  }

  return 'Time not recorded';
}

export function getInitials(name) {
  if (!name || typeof name !== 'string') return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
