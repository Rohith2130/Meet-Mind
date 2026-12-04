const express = require('express');

const { updateTaskJiraMappingsController } = require('../controllers/taskController');

const router = express.Router();

router.post('/jira-mapping', updateTaskJiraMappingsController);

module.exports = router;
