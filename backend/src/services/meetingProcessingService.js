const mongoose = require('mongoose');
const { env } = require('../config/env');

const DefaultModels = {
  User: require('../models/user'),
  Project: require('../models/project'),
  Meeting: require('../models/meeting'),
  Attendance: require('../models/attendance'),
};

function validateProcessRequest(body) {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a valid JSON object.');
  }

  const { company, employees, meeting } = body;

  // 1. Company validation
  if (!company || typeof company !== 'object' || !company.name || typeof company.name !== 'string' || !company.name.trim()) {
    throw new Error('company.name is required and must be a non-empty string.');
  }

  // 2. Employees validation
  if (!Array.isArray(employees) || employees.length === 0) {
    throw new Error('employees must be a non-empty array.');
  }

  const employeeNames = new Set();
  for (let i = 0; i < employees.length; i++) {
    const emp = employees[i];
    if (!emp || typeof emp !== 'object') {
      throw new Error(`employees[${i}] must be an object.`);
    }
    if (!emp.name || typeof emp.name !== 'string' || !emp.name.trim()) {
      throw new Error(`employees[${i}].name is required and must be a string.`);
    }
    if (!emp.email || typeof emp.email !== 'string' || !emp.email.trim()) {
      throw new Error(`employees[${i}].email is required and must be a string.`);
    }
    if (!emp.role || typeof emp.role !== 'string' || !emp.role.trim()) {
      throw new Error(`employees[${i}].role is required and must be a string.`);
    }
    employeeNames.add(emp.name.trim().toLowerCase());
  }

  // 3. Meeting validation
  if (!meeting || typeof meeting !== 'object') {
    throw new Error('meeting object is required.');
  }
  if (!meeting.title || typeof meeting.title !== 'string' || !meeting.title.trim()) {
    throw new Error('meeting.title is required and must be a non-empty string.');
  }
  if (!meeting.projectId || typeof meeting.projectId !== 'string' || !meeting.projectId.trim()) {
    throw new Error('meeting.projectId is required and must be a non-empty string.');
  }

  // 4. Attendees validation
  if (!Array.isArray(meeting.expectedAttendees) || meeting.expectedAttendees.length === 0) {
    throw new Error('meeting.expectedAttendees must be a non-empty array of strings.');
  }
  if (!Array.isArray(meeting.actualAttendees)) {
    throw new Error('meeting.actualAttendees must be an array of strings.');
  }

  // Verify expected attendees are employees
  const expectedSet = new Set();
  for (const name of meeting.expectedAttendees) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new Error('Each expected attendee must be a non-empty string.');
    }
    const clean = name.trim().toLowerCase();
    if (!employeeNames.has(clean)) {
      throw new Error(`Invalid attendee: "${name}" is not listed in employees.`);
    }
    expectedSet.add(clean);
  }

  // Verify actual attendees are in expected attendees
  for (const name of meeting.actualAttendees) {
    if (!name || typeof name !== 'string' || !name.trim()) {
      throw new Error('Each actual attendee must be a non-empty string.');
    }
    const clean = name.trim().toLowerCase();
    if (!expectedSet.has(clean)) {
      throw new Error(`Invalid actual attendee: "${name}" was not in expected attendees list.`);
    }
  }

  // 5. Transcript validation
  if (!meeting.transcript) {
    throw new Error('meeting.transcript is required and cannot be empty.');
  }
  if (typeof meeting.transcript === 'string') {
    if (!meeting.transcript.trim()) {
      throw new Error('meeting.transcript cannot be empty.');
    }
  } else if (Array.isArray(meeting.transcript)) {
    if (meeting.transcript.length === 0) {
      throw new Error('meeting.transcript array cannot be empty.');
    }
  } else {
    throw new Error('meeting.transcript must be a string or array of segments.');
  }
}

let customAiClient = null;

function setAiServiceClient(client) {
  customAiClient = client;
}

async function defaultAiServiceClient(payload) {
  const baseUrl = process.env.AI_SERVICE_URL || env.aiServiceUrl || 'http://127.0.0.1:8000';
  const url = `${baseUrl}/api/meetings/process`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI service processing failed (${response.status}): ${errorText}`);
  }

  return response.json();
}

async function processMeeting(body, options = {}) {
  validateProcessRequest(body);

  const { company, employees, meeting } = body;
  const models = { ...DefaultModels, ...options.models };
  const aiClient = options.aiServiceClient || customAiClient || defaultAiServiceClient;

  // Compute attendance
  const actualSet = new Set(meeting.actualAttendees.map((a) => a.trim().toLowerCase()));
  const absentAttendees = meeting.expectedAttendees.filter(
    (expected) => !actualSet.has(expected.trim().toLowerCase()),
  );

  const absentUsers = absentAttendees.map((name) => {
    const emp = employees.find((e) => e.name.trim().toLowerCase() === name.trim().toLowerCase()) || {};
    return {
      name,
      email: emp.email || '',
      role: emp.role || '',
      reason: 'absent_from_meeting',
    };
  });

  // Optional MongoDB persistence if connection is active
  if (mongoose.connection.readyState === 1 && !options.skipDb) {
    try {
      const userDocs = await Promise.all(
        employees.map((emp) =>
          models.User.findOneAndUpdate(
            { email: emp.email.toLowerCase() },
            { $set: { name: emp.name, email: emp.email.toLowerCase() } },
            { upsert: true, new: true },
          ),
        ),
      );

      const userMap = new Map(userDocs.map((u) => [u.name.toLowerCase(), u._id]));

      const expectedIds = meeting.expectedAttendees
        .map((name) => userMap.get(name.trim().toLowerCase()))
        .filter(Boolean);
      const attendeeIds = meeting.actualAttendees
        .map((name) => userMap.get(name.trim().toLowerCase()))
        .filter(Boolean);

      const meetingDoc = await models.Meeting.create({
        title: meeting.title,
        project: new mongoose.Types.ObjectId(), // Or link existing project
        expectedParticipants: expectedIds,
        attendees: attendeeIds,
        scheduledAt: new Date(),
      });

      // Save attendance statuses
      await Promise.all(
        meeting.expectedAttendees.map((name) => {
          const uId = userMap.get(name.trim().toLowerCase());
          if (!uId) return null;
          const status = actualSet.has(name.trim().toLowerCase()) ? 'present' : 'absent';
          return models.Attendance.findOneAndUpdate(
            { meeting: meetingDoc._id, user: uId },
            { $set: { status } },
            { upsert: true },
          );
        }),
      );
    } catch {
      // Graceful non-blocking db error in test/dev modes
    }
  }

  // Invoke Phase 11 meeting intelligence pipeline
  const pipelineResult = await aiClient(body);

  // Return consolidated response containing all required results
  return {
    meetingId: pipelineResult.meetingId || meeting.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    projectId: meeting.projectId,
    title: meeting.title,
    date: pipelineResult.date || meeting.date || new Date().toISOString(),
    company: company,
    meetingSummary: pipelineResult.meetingSummary || '',
    tasks: pipelineResult.tasks || [],
    decisions: pipelineResult.decisions || [],
    dependencies: pipelineResult.dependencies || [],
    risks: pipelineResult.risks || [],
    projectStateChanges: pipelineResult.projectStateChanges || {},
    projectImpact: pipelineResult.projectImpact || pipelineResult.dependencyIntelligence || null,
    changes: pipelineResult.changes || [],
    deadlines: pipelineResult.deadlines || [],
    jiraResults: pipelineResult.jiraResults || {},
    attendeeInformation: {
      expectedAttendees: meeting.expectedAttendees,
      actualAttendees: meeting.actualAttendees,
      absentAttendees: absentAttendees,
    },
    absentUsers: absentUsers,
    personalizedSummaries: pipelineResult.personalizedSummaries || [],
    emailDeliveries: pipelineResult.emailDeliveries || [],
    pipelineTrace: pipelineResult.pipelineTrace || null,
  };
}

module.exports = {
  validateProcessRequest,
  processMeeting,
  setAiServiceClient,
};
