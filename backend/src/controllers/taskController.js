const { updateTaskJiraMappings } = require('../services/taskService');

async function updateTaskJiraMappingsController(request, response, next) {
  try {
    const { projectId, mappings } = request.body || {};

    if (!projectId || typeof projectId !== 'string' || !projectId.trim()) {
      return response.status(400).json({ error: 'projectId is required.' });
    }

    if (!Array.isArray(mappings) || mappings.length === 0) {
      return response.status(400).json({ error: 'mappings must be a non-empty array.' });
    }

    const updated = await updateTaskJiraMappings(projectId, mappings);

    return response.status(200).json({
      success: true,
      projectId: projectId.trim(),
      updatedCount: updated.length,
      updated,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { updateTaskJiraMappingsController };
