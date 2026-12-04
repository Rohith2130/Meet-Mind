const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mongoose = require('mongoose');

const DefaultMeetingModel = require('../models/meeting');
const DefaultUserModel = require('../models/user');
const { processMeeting: defaultProcessMeeting } = require('./meetingProcessingService');

const DEFAULT_STORE_PATH = path.resolve(
  __dirname,
  '../../../data/generated-context/meeting-sessions.json',
);

function generateRoomCode(existingCodes = new Set()) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 25; attempt++) {
    let suffix = '';
    const bytes = crypto.randomBytes(4);
    for (let i = 0; i < 4; i++) {
      suffix += alphabet[bytes[i] % alphabet.length];
    }
    const code = `MM-${suffix}`;
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  return `MM-${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

function createHttpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

function formatTranscriptLines(entries = []) {
  return entries
    .filter((entry) => entry && entry.text && entry.text.trim())
    .map((entry) => `${entry.speaker || 'Participant'}: ${entry.text.trim()}`)
    .join('\n');
}

function normalizeEmail(email, fallbackName) {
  if (email && typeof email === 'string' && email.trim()) {
    return email.trim().toLowerCase();
  }
  const slug = (fallbackName || 'user')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `${slug || 'participant'}@meetmind.local`;
}

function computeAbsentees(expectedAttendees = [], actualAttendees = []) {
  const actualSet = new Set(actualAttendees.map((name) => name.trim().toLowerCase()));
  return expectedAttendees.filter((name) => !actualSet.has(name.trim().toLowerCase()));
}

function createMeetingRoomService(options = {}) {
  const persistToDisk =
    options.persistToDisk !== undefined
      ? options.persistToDisk
      : process.env.NODE_ENV !== 'test';
  const storePath = options.storePath || DEFAULT_STORE_PATH;
  const skipDb = Boolean(options.skipDb);
  const processMeetingFn = options.processMeetingFn || defaultProcessMeeting;
  const MeetingModel = options.MeetingModel || DefaultMeetingModel;
  const UserModel = options.UserModel || DefaultUserModel;

  const sessionsById = new Map();
  const idByCode = new Map();
  const sseClientsById = new Map();

  function loadInitialSessions() {
    if (!persistToDisk) return;
    try {
      if (!fs.existsSync(storePath)) return;
      const raw = fs.readFileSync(storePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const session of parsed) {
        if (session && session.id) {
          sessionsById.set(session.id, session);
          if (session.roomCode) {
            idByCode.set(session.roomCode.toUpperCase(), session.id);
          }
        }
      }
    } catch {
      // Ignore corrupt/missing local cache file on startup
    }
  }

  function saveToDisk() {
    if (!persistToDisk) return;
    try {
      const dir = path.dirname(storePath);
      fs.mkdirSync(dir, { recursive: true });
      const all = Array.from(sessionsById.values());
      fs.writeFileSync(storePath, JSON.stringify(all, null, 2), 'utf8');
    } catch {
      // Non-fatal in dev environments
    }
  }

  async function syncSessionToMongo(session) {
    if (skipDb || mongoose.connection.readyState !== 1) return;
    try {
      const employees = Array.isArray(session.employees) ? session.employees : [];
      const userDocs = await Promise.all(
        employees.map((emp) =>
          UserModel.findOneAndUpdate(
            { email: normalizeEmail(emp.email, emp.name) },
            { $set: { name: emp.name, email: normalizeEmail(emp.email, emp.name) } },
            { upsert: true, new: true },
          ),
        ),
      );

      const userMap = new Map(userDocs.map((u) => [u.name.toLowerCase(), u._id]));
      const expectedIds = (session.expectedAttendees || [])
        .map((name) => userMap.get(name.trim().toLowerCase()))
        .filter(Boolean);
      const attendeeIds = (session.actualAttendees || [])
        .map((name) => userMap.get(name.trim().toLowerCase()))
        .filter(Boolean);

      await MeetingModel.findOneAndUpdate(
        { roomCode: session.roomCode },
        {
          $set: {
            title: session.title,
            project: session.mongoProjectId || new mongoose.Types.ObjectId(),
            roomCode: session.roomCode,
            projectKey: session.projectId,
            companyName: session.company?.name || 'MeetMind Workspace',
            status: session.status,
            scheduledAt: session.scheduledAt ? new Date(session.scheduledAt) : undefined,
            startedAt: session.startedAt ? new Date(session.startedAt) : undefined,
            endedAt: session.endedAt ? new Date(session.endedAt) : undefined,
            durationSeconds: session.durationSeconds || 0,
            host: session.host,
            expectedParticipants: expectedIds,
            attendees: attendeeIds,
            expectedAttendeeRoster: session.employees,
            actualAttendeeRoster: session.actualAttendees,
            participantEvents: session.participantEvents,
            transcriptEntries: session.transcriptEntries,
            transcriptText: session.transcriptText,
            intelligenceResult: session.intelligenceResult || null,
          },
        },
        { upsert: true, new: true },
      );
    } catch {
      // Graceful non-blocking db sync
    }
  }

  function broadcastEvent(meetingId, eventName, payload) {
    const clients = sseClientsById.get(meetingId);
    if (!clients || clients.size === 0) return;
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of clients) {
      try {
        res.write(serialized);
      } catch {
        clients.delete(res);
      }
    }
  }

  function cloneSession(session) {
    return JSON.parse(JSON.stringify(session));
  }

  function resolveSession(idOrCode) {
    if (!idOrCode || typeof idOrCode !== 'string') {
      throw createHttpError(400, 'Meeting identifier or room code is required.');
    }
    const trimmed = idOrCode.trim();
    if (sessionsById.has(trimmed)) {
      return sessionsById.get(trimmed);
    }
    const upper = trimmed.toUpperCase();
    const mappedId = idByCode.get(upper);
    if (mappedId && sessionsById.has(mappedId)) {
      return sessionsById.get(mappedId);
    }
    throw createHttpError(404, `Meeting "${idOrCode}" was not found.`);
  }

  function ensureRosterIncludes(session, participant) {
    if (!participant || !participant.name || !participant.name.trim()) {
      throw createHttpError(400, 'Participant name is required.');
    }
    const cleanName = participant.name.trim();
    const lowerName = cleanName.toLowerCase();

    let emp = session.employees.find((e) => e.name.trim().toLowerCase() === lowerName);
    if (!emp) {
      emp = {
        name: cleanName,
        email: normalizeEmail(participant.email, cleanName),
        role: (participant.role && participant.role.trim()) || 'Team Member',
      };
      session.employees.push(emp);
    }

    if (!session.expectedAttendees.some((n) => n.trim().toLowerCase() === lowerName)) {
      session.expectedAttendees.push(emp.name);
    }

    return emp;
  }

  function updateAbsentees(session) {
    session.absentAttendees = computeAbsentees(
      session.expectedAttendees,
      session.actualAttendees,
    );
  }

  function createMeetingSession(payload = {}) {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title) {
      throw createHttpError(400, 'Meeting title is required.');
    }

    const projectId =
      typeof payload.projectId === 'string' && payload.projectId.trim()
        ? payload.projectId.trim()
        : 'project-meetmind-core';

    const companyName =
      payload.company && typeof payload.company.name === 'string' && payload.company.name.trim()
        ? payload.company.name.trim()
        : 'Acme Technologies';

    const rawEmployees = Array.isArray(payload.employees) ? payload.employees : [];
    const employees = rawEmployees
      .filter((e) => e && typeof e.name === 'string' && e.name.trim())
      .map((e) => ({
        name: e.name.trim(),
        email: normalizeEmail(e.email, e.name),
        role: (typeof e.role === 'string' && e.role.trim()) || 'Team Member',
      }));

    const hostInput =
      payload.host && typeof payload.host.name === 'string' && payload.host.name.trim()
        ? {
            name: payload.host.name.trim(),
            email: normalizeEmail(payload.host.email, payload.host.name),
            role: (typeof payload.host.role === 'string' && payload.host.role.trim()) || 'Host',
          }
        : employees[0] || {
            name: 'Meeting Host',
            email: 'host@meetmind.local',
            role: 'Meeting Host',
          };

    if (!employees.some((e) => e.name.toLowerCase() === hostInput.name.toLowerCase())) {
      employees.unshift(hostInput);
    }

    const rawExpected =
      Array.isArray(payload.expectedAttendees) && payload.expectedAttendees.length > 0
        ? payload.expectedAttendees.filter((n) => typeof n === 'string' && n.trim()).map((n) => n.trim())
        : employees.map((e) => e.name);

    const expectedAttendees = Array.from(new Set(rawExpected));
    if (!expectedAttendees.some((n) => n.toLowerCase() === hostInput.name.toLowerCase())) {
      expectedAttendees.unshift(hostInput.name);
    }

    for (const expectedName of expectedAttendees) {
      if (!employees.some((e) => e.name.toLowerCase() === expectedName.toLowerCase())) {
        employees.push({
          name: expectedName,
          email: normalizeEmail('', expectedName),
          role: 'Participant',
        });
      }
    }

    const nowIso = new Date().toISOString();
    const startImmediately = payload.startImmediately !== false;
    const roomCode = generateRoomCode(new Set(idByCode.keys()));
    const id = `mtg-${crypto.randomUUID().slice(0, 8)}`;

    const participantEvents = expectedAttendees.map((name) => {
      const emp = employees.find((e) => e.name.toLowerCase() === name.toLowerCase()) || {
        name,
        email: normalizeEmail('', name),
        role: 'Participant',
      };
      const isHostJoining = startImmediately && emp.name.toLowerCase() === hostInput.name.toLowerCase();
      return {
        name: emp.name,
        email: emp.email,
        role: emp.role,
        joinedAt: isHostJoining ? nowIso : null,
        leftAt: null,
        status: isHostJoining ? 'present' : 'invited',
        isActive: isHostJoining,
      };
    });

    const actualAttendees = startImmediately ? [hostInput.name] : [];

    const session = {
      id,
      roomCode,
      title,
      projectId,
      company: { name: companyName },
      employees,
      host: hostInput,
      status: startImmediately ? 'live' : 'scheduled',
      scheduledAt: payload.scheduledAt || nowIso,
      startedAt: startImmediately ? nowIso : null,
      endedAt: null,
      durationSeconds: 0,
      expectedAttendees,
      actualAttendees,
      absentAttendees: computeAbsentees(expectedAttendees, actualAttendees),
      participantEvents,
      transcriptEntries: [],
      transcriptText: '',
      intelligenceResult: null,
      processingError: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    sessionsById.set(session.id, session);
    idByCode.set(session.roomCode, session.id);
    saveToDisk();
    void syncSessionToMongo(session);

    return cloneSession(session);
  }

  function listMeetings(filters = {}) {
    let items = Array.from(sessionsById.values());

    if (filters.status && filters.status !== 'all') {
      items = items.filter((m) => m.status === filters.status);
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.projectId.toLowerCase().includes(q) ||
          m.roomCode.toLowerCase().includes(q) ||
          (m.expectedAttendees || []).some((n) => n.toLowerCase().includes(q)),
      );
    }

    items.sort((a, b) => {
      const aTime = new Date(a.startedAt || a.scheduledAt || a.createdAt).getTime();
      const bTime = new Date(b.startedAt || b.scheduledAt || b.createdAt).getTime();
      return bTime - aTime;
    });

    return items.map((s) => cloneSession(s));
  }

  function getMeeting(idOrCode) {
    return cloneSession(resolveSession(idOrCode));
  }

  function startMeetingSession(idOrCode) {
    const session = resolveSession(idOrCode);
    if (session.status === 'completed') {
      throw createHttpError(409, 'Completed meetings cannot be restarted.');
    }
    const nowIso = new Date().toISOString();
    if (session.status !== 'live') {
      session.status = 'live';
      session.startedAt = session.startedAt || nowIso;
    }
    session.updatedAt = nowIso;
    saveToDisk();
    void syncSessionToMongo(session);
    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  function joinMeetingSession(idOrCode, participant = {}) {
    const session = resolveSession(idOrCode);
    if (session.status === 'completed') {
      throw createHttpError(409, 'This meeting has already ended.');
    }

    const emp = ensureRosterIncludes(session, participant);
    const nowIso = new Date().toISOString();

    if (session.status === 'scheduled') {
      session.status = 'live';
      session.startedAt = session.startedAt || nowIso;
    }

    let event = session.participantEvents.find(
      (p) => p.name.trim().toLowerCase() === emp.name.toLowerCase(),
    );
    if (!event) {
      event = {
        name: emp.name,
        email: emp.email,
        role: emp.role,
        joinedAt: nowIso,
        leftAt: null,
        status: 'present',
        isActive: true,
      };
      session.participantEvents.push(event);
    } else {
      event.email = emp.email || event.email;
      event.role = emp.role || event.role;
      event.joinedAt = event.joinedAt || nowIso;
      event.leftAt = null;
      event.status = 'present';
      event.isActive = true;
    }

    if (!session.actualAttendees.some((n) => n.trim().toLowerCase() === emp.name.toLowerCase())) {
      session.actualAttendees.push(emp.name);
    }

    updateAbsentees(session);
    session.updatedAt = nowIso;

    saveToDisk();
    void syncSessionToMongo(session);

    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'participant_joined', { participant: event, meeting: snapshot });
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  function leaveMeetingSession(idOrCode, participant = {}) {
    const session = resolveSession(idOrCode);
    const cleanName = typeof participant.name === 'string' ? participant.name.trim() : '';
    if (!cleanName) {
      throw createHttpError(400, 'Participant name is required to leave the meeting.');
    }

    const nowIso = new Date().toISOString();
    const event = session.participantEvents.find(
      (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase(),
    );
    if (event) {
      event.isActive = false;
      event.leftAt = nowIso;
    }

    session.updatedAt = nowIso;
    saveToDisk();
    void syncSessionToMongo(session);

    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'participant_left', { name: cleanName, meeting: snapshot });
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  function addTranscriptEntry(idOrCode, entry = {}) {
    const session = resolveSession(idOrCode);
    if (session.status === 'completed') {
      throw createHttpError(409, 'Cannot add transcript lines to a completed meeting.');
    }

    const text = typeof entry.text === 'string' ? entry.text.trim() : '';
    if (!text) {
      throw createHttpError(400, 'Transcript entry text cannot be empty.');
    }

    const speakerName =
      typeof entry.speaker === 'string' && entry.speaker.trim()
        ? entry.speaker.trim()
        : session.host?.name || 'Participant';

    const nowIso = new Date().toISOString();
    if (session.status === 'scheduled') {
      session.status = 'live';
      session.startedAt = session.startedAt || nowIso;
    }

    const source = ['speech', 'chat', 'note'].includes(entry.source) ? entry.source : 'chat';
    const newEntry = {
      id: `line-${crypto.randomUUID().slice(0, 8)}`,
      speaker: speakerName,
      speakerEmail: entry.speakerEmail ? normalizeEmail(entry.speakerEmail, speakerName) : undefined,
      text,
      source,
      timestamp: entry.timestamp || nowIso,
    };

    session.transcriptEntries.push(newEntry);
    session.transcriptText = formatTranscriptLines(session.transcriptEntries);
    session.updatedAt = nowIso;

    saveToDisk();
    void syncSessionToMongo(session);

    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'transcript_entry', { entry: newEntry, meeting: snapshot });
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  async function processCompletedMeeting(idOrCode, overrides = {}) {
    const session = resolveSession(idOrCode);
    const transcript =
      typeof overrides.transcript === 'string' && overrides.transcript.trim()
        ? overrides.transcript.trim()
        : session.transcriptText && session.transcriptText.trim()
          ? session.transcriptText.trim()
          : formatTranscriptLines(session.transcriptEntries);

    if (!transcript) {
      throw createHttpError(400, 'Meeting transcript is empty. Record discussion lines before generating a summary.');
    }

    session.transcriptText = transcript;

    const payload = {
      company: session.company || { name: 'Acme Technologies' },
      employees: session.employees,
      meeting: {
        title: session.title,
        projectId: session.projectId,
        date: session.startedAt || session.scheduledAt || session.createdAt,
        expectedAttendees: session.expectedAttendees,
        actualAttendees: session.actualAttendees,
        transcript,
      },
    };

    const intelligenceResult = await processMeetingFn(payload, { skipDb });
    const enrichedResult = {
      ...intelligenceResult,
      sessionId: session.id,
      roomCode: session.roomCode,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      durationSeconds: session.durationSeconds,
      transcriptText: session.transcriptText,
      transcriptEntries: session.transcriptEntries,
    };

    session.intelligenceResult = enrichedResult;
    session.processingError = null;
    session.updatedAt = new Date().toISOString();

    saveToDisk();
    void syncSessionToMongo(session);

    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  async function endMeetingSession(idOrCode, endOptions = {}) {
    const session = resolveSession(idOrCode);
    const nowIso = new Date().toISOString();

    if (session.status !== 'completed') {
      session.status = 'completed';
      session.startedAt = session.startedAt || session.scheduledAt || session.createdAt || nowIso;
      session.endedAt = nowIso;

      const startMs = new Date(session.startedAt).getTime();
      const endMs = new Date(session.endedAt).getTime();
      session.durationSeconds = Number.isFinite(startMs) && Number.isFinite(endMs)
        ? Math.max(0, Math.round((endMs - startMs) / 1000))
        : 0;

      for (const event of session.participantEvents) {
        if (event.isActive) {
          event.isActive = false;
          event.leftAt = event.leftAt || nowIso;
        }
        if (event.status !== 'present') {
          event.status = 'absent';
        }
      }
    }

    if (typeof endOptions.transcript === 'string' && endOptions.transcript.trim()) {
      session.transcriptText = endOptions.transcript.trim();
    } else if (!session.transcriptText && session.transcriptEntries.length > 0) {
      session.transcriptText = formatTranscriptLines(session.transcriptEntries);
    }

    updateAbsentees(session);
    session.updatedAt = nowIso;

    saveToDisk();

    const shouldAutoProcess =
      endOptions.autoProcess === true ||
      (endOptions.autoProcess !== false && Boolean(session.transcriptText && session.transcriptText.trim()));

    if (shouldAutoProcess && session.transcriptText && session.transcriptText.trim()) {
      try {
        return await processCompletedMeeting(session.id);
      } catch (err) {
        session.processingError = err.message || 'Summary generation failed';
        saveToDisk();
      }
    }

    void syncSessionToMongo(session);
    const snapshot = cloneSession(session);
    broadcastEvent(session.id, 'meeting_ended', snapshot);
    broadcastEvent(session.id, 'room_updated', snapshot);
    return snapshot;
  }

  function registerSseClient(idOrCode, res) {
    const session = resolveSession(idOrCode);
    let clients = sseClientsById.get(session.id);
    if (!clients) {
      clients = new Set();
      sseClientsById.set(session.id, clients);
    }
    clients.add(res);
    return {
      session: cloneSession(session),
      unregister: () => {
        clients.delete(res);
      },
    };
  }

  function relaySignal(idOrCode, signalPayload = {}) {
    const session = resolveSession(idOrCode);
    if (!signalPayload || !signalPayload.from || !signalPayload.type) {
      throw createHttpError(400, 'Signal payload requires "from" and "type".');
    }
    broadcastEvent(session.id, 'webrtc_signal', signalPayload);
    return { relayed: true };
  }

  loadInitialSessions();

  return {
    createMeetingSession,
    listMeetings,
    getMeeting,
    startMeetingSession,
    joinMeetingSession,
    leaveMeetingSession,
    addTranscriptEntry,
    endMeetingSession,
    processCompletedMeeting,
    registerSseClient,
    relaySignal,
  };
}

const defaultMeetingRoomService = createMeetingRoomService();

module.exports = {
  createMeetingRoomService,
  defaultMeetingRoomService,
  generateRoomCode,
  formatTranscriptLines,
};
