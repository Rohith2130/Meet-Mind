const DefaultModels = {
  User: require('../models/user'),
  Task: require('../models/task'),
  Decision: require('../models/decision'),
  Dependency: require('../models/dependency'),
  ProjectState: require('../models/projectState'),
};

const TASK_STATUSES = new Set(['todo', 'in_progress', 'done', 'blocked']);

async function saveMeetingContext(analysis, modelOverrides = {}) {
  const models = { ...DefaultModels, ...modelOverrides };
  const project = analysis.project_id;
  const meeting = analysis.meeting_id;

  if (!project || !meeting) {
    throw new Error('Meeting analysis must include project_id and meeting_id.');
  }

  const tasks = [];
  for (const extractedTask of analysis.tasks || []) {
    tasks.push(await saveTask(extractedTask, { project, meeting, models }));
  }

  const decisions = [];
  for (const extractedDecision of analysis.decisions || []) {
    decisions.push(await saveDecision(extractedDecision, { project, meeting, models }));
  }

  const dependencies = [];
  for (const extractedDependency of analysis.dependencies || []) {
    const dependency = await saveDependency(extractedDependency, { project, meeting, models });
    if (dependency) {
      dependencies.push(dependency);
    }
  }

  const projectState = await models.ProjectState.findOneAndUpdate(
    { project },
    {
      $set: {
        summary: analysis.summary || '',
        lastUpdatedFromMeeting: meeting,
      },
      $setOnInsert: { project },
    },
    { new: true, upsert: true },
  );

  return { tasks, decisions, dependencies, projectState };
}

async function saveTask(task, { project, meeting, models }) {
  const update = {
    description: task.description || undefined,
    lastUpdatedFromMeeting: meeting,
  };

  if (task.assignee) {
    const user = await models.User.findOne({ name: task.assignee });
    if (user) {
      update.assignee = user._id;
    } else {
      update.assigneeName = task.assignee;
    }
  }

  if (task.deadline) {
    const parsedDeadline = parseIsoDeadline(task.deadline);
    if (parsedDeadline) {
      update.deadline = parsedDeadline;
    } else {
      update.deadlineSourceText = task.deadline;
    }
  }

  if (TASK_STATUSES.has(task.status)) {
    update.status = task.status;
  }

  return models.Task.findOneAndUpdate(
    { project, title: task.title },
    {
      $set: update,
      $setOnInsert: {
        project,
        title: task.title,
        createdFromMeeting: meeting,
      },
    },
    { new: true, upsert: true },
  );
}

function saveDecision(decision, { project, meeting, models }) {
  return models.Decision.findOneAndUpdate(
    { project, meeting, summary: decision.summary },
    {
      $set: { summary: decision.summary },
      $setOnInsert: { project, meeting },
    },
    { new: true, upsert: true },
  );
}

async function saveDependency(dependency, { project, meeting, models }) {
  const [blockedTask, blockingTask] = await Promise.all([
    models.Task.findOne({ project, title: dependency.blocked_task }),
    models.Task.findOne({ project, title: dependency.blocking_task }),
  ]);

  if (!blockedTask || !blockingTask) {
    return null;
  }

  return models.Dependency.findOneAndUpdate(
    { blockedTask: blockedTask._id, blockingTask: blockingTask._id },
    {
      $set: { sourceMeeting: meeting },
      $setOnInsert: { blockedTask: blockedTask._id, blockingTask: blockingTask._id },
    },
    { new: true, upsert: true },
  );
}

function parseIsoDeadline(value) {
  if (!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) {
    return null;
  }

  const deadline = new Date(value);
  return Number.isNaN(deadline.getTime()) ? null : deadline;
}

module.exports = { saveMeetingContext };
