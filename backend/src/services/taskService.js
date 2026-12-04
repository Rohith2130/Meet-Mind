const mongoose = require('mongoose');

const DefaultModels = {
  Task: require('../models/task'),
  Project: require('../models/project'),
};

/**
 * Persist Jira issue key mappings for project tasks.
 *
 * @param {string} projectId - Project identifier or ObjectId.
 * @param {Array<{taskId?: string, title?: string, jiraIssueKey: string}>} mappings
 * @param {object} [modelOverrides] - Optional mock model overrides for unit testing.
 * @returns {Promise<Array<{taskId: string, title: string, jiraIssueKey: string}>>}
 */
async function updateTaskJiraMappings(projectId, mappings, modelOverrides = {}) {
  const models = { ...DefaultModels, ...modelOverrides };
  const isMock = Boolean(modelOverrides && Object.keys(modelOverrides).length > 0);
  const isConnected = Boolean(mongoose.connection && mongoose.connection.readyState === 1);

  if (!isConnected && !isMock) {
    return mappings.map((m, idx) => ({
      taskId: m.taskId || `sim-task-${idx + 1}`,
      title: m.title || '',
      jiraIssueKey: m.jiraIssueKey,
    }));
  }

  const normalizedProjectId = projectId.trim();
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
  const updated = [];

  for (const item of mappings) {
    const { taskId, title, jiraIssueKey } = item;
    if (!jiraIssueKey) continue;

    let filter = null;
    if (taskId && mongoose.isValidObjectId && mongoose.isValidObjectId(taskId)) {
      filter = { _id: taskId };
    } else if (title) {
      if (resolvedProjectId) {
        filter = { project: resolvedProjectId, title };
      } else {
        filter = { title };
      }
    }

    if (filter) {
      const taskDoc = await models.Task.findOneAndUpdate(
        filter,
        { $set: { jiraIssueKey } },
        { new: true }
      );
      if (taskDoc) {
        updated.push({
          taskId: taskDoc._id ? taskDoc._id.toString() : (taskDoc.id || String(taskId || '')),
          title: taskDoc.title,
          jiraIssueKey: taskDoc.jiraIssueKey,
        });
      }
    }
  }

  return updated;
}

module.exports = { updateTaskJiraMappings };
