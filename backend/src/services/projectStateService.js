const mongoose = require('mongoose');

const DefaultModels = {
  Project: require('../models/project'),
  ProjectState: require('../models/projectState'),
  Task: require('../models/task'),
  Decision: require('../models/decision'),
  Dependency: require('../models/dependency'),
  User: require('../models/user'),
};

/**
 * Retrieve the structured state for a project by ID or key.
 *
 * @param {string} projectId - The project identifier or MongoDB ObjectId.
 * @param {object} [modelOverrides] - Optional model mock overrides for unit testing.
 * @returns {Promise<object>} Structured project state.
 */
async function getProjectState(projectId, modelOverrides = {}) {
  if (!projectId || typeof projectId !== 'string' || !projectId.trim()) {
    throw new Error('projectId is required to retrieve project state.');
  }

  const normalizedProjectId = projectId.trim();
  const isMock = Boolean(modelOverrides && Object.keys(modelOverrides).length > 0);
  const models = { ...DefaultModels, ...modelOverrides };

  const isObjectId = Boolean(mongoose.isValidObjectId && mongoose.isValidObjectId(normalizedProjectId));

  let projectDoc = null;
  try {
    const projectFilter = isObjectId
      ? { $or: [{ _id: normalizedProjectId }, { key: normalizedProjectId }] }
      : { key: normalizedProjectId };
    projectDoc = await models.Project.findOne(projectFilter);
  } catch {
    projectDoc = null;
  }

  const resolvedProjectId = projectDoc ? projectDoc._id : (isObjectId ? normalizedProjectId : null);

  let projectState = null;
  let rawTasks = [];
  let rawDecisions = [];

  if (resolvedProjectId) {
    [projectState, rawTasks, rawDecisions] = await Promise.all([
      models.ProjectState.findOne({ project: resolvedProjectId }),
      models.Task.find({ project: resolvedProjectId }),
      models.Decision.find({ project: resolvedProjectId }),
    ]);
  } else if (isMock) {
    [projectState, rawTasks, rawDecisions] = await Promise.all([
      models.ProjectState.findOne({ project: normalizedProjectId }),
      models.Task.find({ project: normalizedProjectId }),
      models.Decision.find({ project: normalizedProjectId }),
    ]);
  }

  const taskList = Array.isArray(rawTasks) ? rawTasks : [];
  const decisionList = Array.isArray(rawDecisions) ? rawDecisions : [];

  // Build task ID map for dependency resolution
  const taskIdToTask = new Map();
  for (const task of taskList) {
    const idStr = task._id ? task._id.toString() : String(task.id || '');
    if (idStr) {
      taskIdToTask.set(idStr, task);
    }
  }

  // Retrieve dependencies for the project's tasks
  const taskIds = Array.from(taskIdToTask.keys());
  let rawDependencies = [];
  if (taskIds.length > 0) {
    const depFilter = isMock
      ? { blockedTask: { $in: taskIds } }
      : {
          blockedTask: {
            $in: taskIds.filter((id) => mongoose.isValidObjectId && mongoose.isValidObjectId(id)),
          },
        };
    rawDependencies = await models.Dependency.find(depFilter);
  }
  const dependencyList = Array.isArray(rawDependencies) ? rawDependencies : [];

  // Map dependencies with task titles
  const mappedDependencies = [];
  const blockedToBlockingTitles = new Map();

  for (const dep of dependencyList) {
    const blockedId = dep.blockedTask ? dep.blockedTask.toString() : '';
    const blockingId = dep.blockingTask ? dep.blockingTask.toString() : '';

    const blockedTask = taskIdToTask.get(blockedId);
    const blockingTask = taskIdToTask.get(blockingId);

    const blockedTitle = blockedTask ? blockedTask.title : blockedId;
    const blockingTitle = blockingTask ? blockingTask.title : blockingId;

    mappedDependencies.push({
      blocked_task: blockedTitle,
      blocking_task: blockingTitle,
      source_meeting: dep.sourceMeeting ? dep.sourceMeeting.toString() : null,
    });

    if (!blockedToBlockingTitles.has(blockedTitle)) {
      blockedToBlockingTitles.set(blockedTitle, []);
    }
    blockedToBlockingTitles.get(blockedTitle).push(blockingTitle);
  }

  // Map tasks with resolved assignee, deadline, and dependencies
  const mappedTasks = taskList.map((task) => {
    let assigneeName = task.assigneeName || null;
    if (task.assignee && typeof task.assignee === 'object' && task.assignee.name) {
      assigneeName = task.assignee.name;
    }

    let deadlineStr = null;
    if (task.deadline instanceof Date && !Number.isNaN(task.deadline.getTime())) {
      deadlineStr = task.deadline.toISOString();
    } else if (typeof task.deadline === 'string') {
      deadlineStr = task.deadline;
    } else if (task.deadlineSourceText) {
      deadlineStr = task.deadlineSourceText;
    }

    return {
      id: task._id ? task._id.toString() : task.id,
      title: task.title,
      description: task.description || null,
      assignee: assigneeName,
      deadline: deadlineStr,
      status: task.status || 'todo',
      priority: task.priority || 'medium',
      jiraIssueKey: task.jiraIssueKey || null,
      dependsOn: blockedToBlockingTitles.get(task.title) || [],
      createdFromMeeting: task.createdFromMeeting ? task.createdFromMeeting.toString() : null,
      lastUpdatedFromMeeting: task.lastUpdatedFromMeeting ? task.lastUpdatedFromMeeting.toString() : null,
    };
  });

  // Map decisions
  const mappedDecisions = decisionList.map((decision) => ({
    id: decision._id ? decision._id.toString() : decision.id,
    summary: decision.summary,
    meeting: decision.meeting ? decision.meeting.toString() : null,
  }));

  return {
    projectId: normalizedProjectId,
    projectName: projectDoc ? projectDoc.name : null,
    summary: projectState ? projectState.summary : '',
    lastUpdatedFromMeeting: projectState && projectState.lastUpdatedFromMeeting
      ? projectState.lastUpdatedFromMeeting.toString()
      : null,
    activeTasks: mappedTasks,
    decisions: mappedDecisions,
    dependencies: mappedDependencies,
  };
}

module.exports = { getProjectState };
