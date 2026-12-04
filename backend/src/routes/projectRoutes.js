const express = require('express');

const {
  getProjectStateController,
  getProjectIntelligenceController,
} = require('../controllers/projectController');

const router = express.Router();

router.get('/:projectId/state', getProjectStateController);
router.get('/:projectId/intelligence', getProjectIntelligenceController);

module.exports = router;
