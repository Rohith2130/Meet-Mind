const { getProjectState } = require('../services/projectStateService');
const { computeProjectIntelligence } = require('../services/dependencyIntelligenceService');

async function getProjectStateController(request, response, next) {
  try {
    const { projectId } = request.params;
    const state = await getProjectState(projectId);
    response.status(200).json(state);
  } catch (error) {
    next(error);
  }
}

async function getProjectIntelligenceController(request, response, next) {
  try {
    const { projectId } = request.params;
    const intelligence = await computeProjectIntelligence(projectId);
    response.status(200).json(intelligence);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getProjectStateController,
  getProjectIntelligenceController,
};
