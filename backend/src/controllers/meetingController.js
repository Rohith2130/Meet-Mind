const { processMeeting, validateProcessRequest } = require('../services/meetingProcessingService');
const { defaultMeetingRoomService } = require('../services/meetingRoomService');

async function processMeetingController(request, response) {
  try {
    try {
      validateProcessRequest(request.body);
    } catch (validationError) {
      return response.status(400).json({
        error: validationError.message,
      });
    }

    const result = await processMeeting(request.body);
    return response.status(200).json(result);
  } catch (error) {
    return response.status(error.statusCode || 502).json({
      error: error.message || 'Meeting intelligence processing failed',
    });
  }
}

function handleRoomError(response, error, fallbackMessage) {
  return response.status(error.statusCode || 500).json({
    error: error.message || fallbackMessage,
  });
}

function createMeetingRoomControllers(roomService = defaultMeetingRoomService) {
  return {
    listMeetingsController(request, response) {
      try {
        const { status, search } = request.query || {};
        const meetings = roomService.listMeetings({ status, search });
        return response.status(200).json({ meetings });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to list meetings');
      }
    },

    createMeetingController(request, response) {
      try {
        const meeting = roomService.createMeetingSession(request.body || {});
        return response.status(201).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to create meeting');
      }
    },

    getMeetingController(request, response) {
      try {
        const meeting = roomService.getMeeting(request.params.idOrCode);
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to load meeting');
      }
    },

    startMeetingController(request, response) {
      try {
        const meeting = roomService.startMeetingSession(request.params.idOrCode);
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to start meeting');
      }
    },

    joinMeetingController(request, response) {
      try {
        const meeting = roomService.joinMeetingSession(
          request.params.idOrCode,
          request.body || {},
        );
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to join meeting');
      }
    },

    leaveMeetingController(request, response) {
      try {
        const meeting = roomService.leaveMeetingSession(
          request.params.idOrCode,
          request.body || {},
        );
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to leave meeting');
      }
    },

    addTranscriptController(request, response) {
      try {
        const meeting = roomService.addTranscriptEntry(
          request.params.idOrCode,
          request.body || {},
        );
        return response.status(201).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to add transcript entry');
      }
    },

    async endMeetingController(request, response) {
      try {
        const meeting = await roomService.endMeetingSession(
          request.params.idOrCode,
          request.body || {},
        );
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to end meeting');
      }
    },

    async processSessionController(request, response) {
      try {
        const meeting = await roomService.processCompletedMeeting(
          request.params.idOrCode,
          request.body || {},
        );
        return response.status(200).json({ meeting });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to process meeting summary');
      }
    },

    meetingEventsController(request, response) {
      try {
        response.setHeader('Content-Type', 'text/event-stream');
        response.setHeader('Cache-Control', 'no-cache');
        response.setHeader('Connection', 'keep-alive');
        if (typeof response.flushHeaders === 'function') {
          response.flushHeaders();
        }

        const { session, unregister } = roomService.registerSseClient(
          request.params.idOrCode,
          response,
        );

        response.write(`event: room_updated\ndata: ${JSON.stringify(session)}\n\n`);

        const heartbeat = setInterval(() => {
          try {
            response.write(': keep-alive\n\n');
          } catch {
            clearInterval(heartbeat);
            unregister();
          }
        }, 25000);

        request.on('close', () => {
          clearInterval(heartbeat);
          unregister();
        });
      } catch (error) {
        return handleRoomError(response, error, 'Failed to subscribe to meeting events');
      }
    },

    relaySignalController(request, response) {
      try {
        const result = roomService.relaySignal(request.params.idOrCode, request.body || {});
        return response.status(200).json(result);
      } catch (error) {
        return handleRoomError(response, error, 'Failed to relay WebRTC signal');
      }
    },
  };
}

const defaultControllers = createMeetingRoomControllers();

module.exports = {
  processMeetingController,
  createMeetingRoomControllers,
  ...defaultControllers,
};
