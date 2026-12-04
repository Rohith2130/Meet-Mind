const express = require('express');

const {
  processMeetingController,
  listMeetingsController,
  createMeetingController,
  getMeetingController,
  startMeetingController,
  joinMeetingController,
  leaveMeetingController,
  addTranscriptController,
  endMeetingController,
  processSessionController,
  meetingEventsController,
  relaySignalController,
} = require('../controllers/meetingController');

const router = express.Router();

router.post('/process', processMeetingController);

router.get('/', listMeetingsController);
router.post('/', createMeetingController);
router.get('/:idOrCode', getMeetingController);
router.post('/:idOrCode/start', startMeetingController);
router.post('/:idOrCode/join', joinMeetingController);
router.post('/:idOrCode/leave', leaveMeetingController);
router.post('/:idOrCode/transcript', addTranscriptController);
router.post('/:idOrCode/end', endMeetingController);
router.post('/:idOrCode/process', processSessionController);
router.get('/:idOrCode/events', meetingEventsController);
router.post('/:idOrCode/signal', relaySignalController);

module.exports = router;
