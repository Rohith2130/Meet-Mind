/**
 * MeetMind API Service Client connecting to Express Backend (Port 3000 / Vite Proxy)
 */

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

async function handleResponse(response) {
  if (!response.ok) {
    let errorDetail = 'API request failed';
    try {
      const data = await response.json();
      errorDetail = data.error || data.message || JSON.stringify(data);
    } catch {
      errorDetail = await response.text();
    }
    throw new Error(errorDetail || `HTTP Error ${response.status}`);
  }
  return response.json();
}

export async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/health`, {
      headers: { Accept: 'application/json' },
    });
    return await handleResponse(res);
  } catch (error) {
    return { status: 'offline', error: error.message };
  }
}

export async function processMeeting(payload) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/process`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return await handleResponse(res);
}

export async function listMeetingSessions({ status, search } = {}) {
  const params = new URLSearchParams();
  if (status && status !== 'all') params.set('status', status);
  if (search && search.trim()) params.set('search', search.trim());
  const query = params.toString();
  const res = await fetch(`${API_BASE_URL}/api/meetings${query ? `?${query}` : ''}`, {
    headers: { Accept: 'application/json' },
  });
  return await handleResponse(res);
}

export async function createMeetingSession(payload) {
  const res = await fetch(`${API_BASE_URL}/api/meetings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return await handleResponse(res);
}

export async function getMeetingSession(idOrCode) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}`, {
    headers: { Accept: 'application/json' },
  });
  return await handleResponse(res);
}

export async function joinMeetingSession(idOrCode, participant) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/join`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(participant),
  });
  return await handleResponse(res);
}

export async function leaveMeetingSession(idOrCode, participant) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/leave`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(participant),
  });
  return await handleResponse(res);
}

export async function addMeetingTranscript(idOrCode, entry) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/transcript`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(entry),
  });
  return await handleResponse(res);
}

export async function endMeetingSession(idOrCode, options = {}) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/end`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(options),
  });
  return await handleResponse(res);
}

export async function processMeetingSession(idOrCode, overrides = {}) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/process`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(overrides),
  });
  return await handleResponse(res);
}

export async function sendMeetingSignal(idOrCode, signalPayload) {
  const res = await fetch(`${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/signal`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(signalPayload),
  });
  return await handleResponse(res);
}

export function subscribeMeetingEvents(idOrCode, handlers = {}) {
  if (typeof EventSource === 'undefined') {
    return () => {};
  }
  const source = new EventSource(
    `${API_BASE_URL}/api/meetings/${encodeURIComponent(idOrCode)}/events`,
  );

  const eventTypes = ['room_updated', 'participant_joined', 'participant_left', 'transcript_entry', 'meeting_ended', 'webrtc_signal'];
  for (const eventName of eventTypes) {
    source.addEventListener(eventName, (event) => {
      try {
        const data = JSON.parse(event.data);
        handlers[eventName]?.(data);
      } catch {
        // Ignore malformed SSE payload
      }
    });
  }

  source.onerror = () => {
    handlers.onError?.();
  };

  return () => {
    source.close();
  };
}

export async function fetchProjectState(projectId) {
  const res = await fetch(`${API_BASE_URL}/api/projects/${encodeURIComponent(projectId)}/state`, {
    headers: { Accept: 'application/json' },
  });
  return await handleResponse(res);
}

export async function fetchProjectIntelligence(projectId) {
  const res = await fetch(`${API_BASE_URL}/api/projects/${encodeURIComponent(projectId)}/intelligence`, {
    headers: { Accept: 'application/json' },
  });
  return await handleResponse(res);
}
