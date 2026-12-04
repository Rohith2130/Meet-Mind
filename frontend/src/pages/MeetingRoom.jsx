import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  StopCircle,
  Copy,
  Check,
  Send,
  Users,
  MessageSquareText,
  Clock,
  Sparkles,
  Captions,
  Radio,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import Button from '../components/common/Button';
import Badge from '../components/common/Badge';
import Alert from '../components/common/Alert';
import {
  addMeetingTranscript,
  endMeetingSession,
  getMeetingSession,
  leaveMeetingSession,
  subscribeMeetingEvents,
} from '../services/api';
import { formatDuration, formatShortTime, getInitials } from '../utils/meetingTime';

export default function MeetingRoom({
  initialMeeting,
  currentUser,
  onMeetingEnded,
  onLeaveRoom,
}) {
  const [meeting, setMeeting] = useState(initialMeeting);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);

  // Media & Live Speech Captions
  const [isMicOn, setIsMicOn] = useState(false);
  const [isCamOn, setIsCamOn] = useState(false);
  const [isCaptionsOn, setIsCaptionsOn] = useState(false);
  const [interimCaption, setInterimCaption] = useState('');
  const [mediaNotice, setMediaNotice] = useState('');

  // Transcript / Discussion input
  const [messageText, setMessageText] = useState('');
  const [speakerName, setSpeakerName] = useState(currentUser?.name || '');
  const [isSendingLine, setIsSendingLine] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [error, setError] = useState('');

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recognitionRef = useRef(null);
  const transcriptBottomRef = useRef(null);

  useEffect(() => {
    setMeeting(initialMeeting);
  }, [initialMeeting]);

  // Live elapsed timer based on meeting.startedAt
  useEffect(() => {
    if (!meeting?.startedAt) return undefined;
    const computeElapsed = () => {
      const startMs = new Date(meeting.startedAt).getTime();
      if (Number.isNaN(startMs)) return 0;
      return Math.max(0, Math.floor((Date.now() - startMs) / 1000));
    };
    setElapsedSeconds(computeElapsed());
    const timer = setInterval(() => {
      setElapsedSeconds(computeElapsed());
    }, 1000);
    return () => clearInterval(timer);
  }, [meeting?.startedAt]);

  // SSE subscription for multi-client real-time sync
  useEffect(() => {
    if (!meeting?.id) return undefined;
    const unsubscribe = subscribeMeetingEvents(meeting.id, {
      room_updated: (updated) => {
        if (updated && updated.id) {
          setMeeting(updated);
        }
      },
      meeting_ended: (ended) => {
        if (ended && ended.id) {
          setMeeting(ended);
        }
      },
    });
    return () => {
      unsubscribe();
    };
  }, [meeting?.id]);

  // Auto-scroll transcript feed
  useEffect(() => {
    if (typeof transcriptBottomRef.current?.scrollIntoView === 'function') {
      transcriptBottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [meeting?.transcriptEntries?.length]);

  // Cleanup camera & speech recognition on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, []);

  const toggleCamera = async () => {
    setMediaNotice('');
    if (isCamOn) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setIsCamOn(false);
      return;
    }

    if (!navigator?.mediaDevices?.getUserMedia) {
      setMediaNotice('Camera preview is unavailable in this browser environment.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      setIsCamOn(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setMediaNotice('Camera permission was denied or no camera device was found.');
    }
  };

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop error
      }
      recognitionRef.current = null;
    }
    setInterimCaption('');
    setIsCaptionsOn(false);
    setIsMicOn(false);
  };

  const toggleLiveCaptions = () => {
    setMediaNotice('');
    if (isCaptionsOn) {
      stopSpeechRecognition();
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setMediaNotice(
        'Browser voice recognition is not supported here. Use the speaker-tagged transcript input on the right.',
      );
      setIsMicOn((prev) => !prev);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onresult = async (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcriptPiece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            const cleanText = transcriptPiece.trim();
            if (cleanText && meeting?.id) {
              try {
                const data = await addMeetingTranscript(meeting.id, {
                  speaker: speakerName || currentUser?.name,
                  speakerEmail: currentUser?.email,
                  text: cleanText,
                  source: 'speech',
                });
                setMeeting(data.meeting);
              } catch {
                // Non-fatal
              }
            }
          } else {
            interim += transcriptPiece;
          }
        }
        setInterimCaption(interim);
      };

      recognition.onerror = () => {
        setMediaNotice('Microphone speech capture stopped. You can continue typing lines manually.');
        stopSpeechRecognition();
      };

      recognition.onend = () => {
        setInterimCaption('');
      };

      recognition.start();
      recognitionRef.current = recognition;
      setIsCaptionsOn(true);
      setIsMicOn(true);
    } catch {
      setMediaNotice('Could not start voice recognition. Use the transcript input panel.');
    }
  };

  const handleSendLine = async (e) => {
    e.preventDefault();
    const clean = messageText.trim();
    if (!clean || isSendingLine || !meeting?.id) return;

    setError('');
    setIsSendingLine(true);
    try {
      const data = await addMeetingTranscript(meeting.id, {
        speaker: speakerName || currentUser?.name || 'Participant',
        speakerEmail: currentUser?.email,
        text: clean,
        source: 'chat',
      });
      setMeeting(data.meeting);
      setMessageText('');
    } catch (err) {
      setError(err.message || 'Failed to add transcript line.');
    } finally {
      setIsSendingLine(false);
    }
  };

  const handleLoadQuickDialogue = async () => {
    if (!meeting?.id || isSendingLine) return;
    setIsSendingLine(true);
    setError('');
    try {
      const presentNames = meeting.actualAttendees?.length
        ? meeting.actualAttendees
        : [currentUser?.name || 'Host'];
      const absentCandidate = meeting.absentAttendees?.[0] || 'Akhil Sharma';
      const primarySpeaker = presentNames[0];
      const secondarySpeaker = presentNames[1] || primarySpeaker;

      const lines = [
        {
          speaker: primarySpeaker,
          text: `Let's review the deliverables for ${meeting.title}. ${absentCandidate} will own the core backend API implementation by Friday.`,
          source: 'note',
        },
        {
          speaker: secondarySpeaker,
          text: `Frontend integration is blocked until ${absentCandidate} exposes the new endpoints. We agreed to adopt RSA-256 for signing tokens.`,
          source: 'note',
        },
      ];

      let latest = meeting;
      for (const line of lines) {
        const res = await addMeetingTranscript(meeting.id, line);
        latest = res.meeting;
      }
      setMeeting(latest);
    } catch (err) {
      setError(err.message || 'Could not append sample discussion.');
    } finally {
      setIsSendingLine(false);
    }
  };

  const handleRefreshRoom = async () => {
    if (!meeting?.id) return;
    try {
      const data = await getMeetingSession(meeting.id);
      setMeeting(data.meeting);
    } catch {
      // Ignore transient refresh error
    }
  };

  const handleCopyCode = async () => {
    if (!meeting?.roomCode) return;
    try {
      await navigator.clipboard.writeText(meeting.roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleLeave = async () => {
    stopSpeechRecognition();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    try {
      if (meeting?.id && currentUser?.name) {
        await leaveMeetingSession(meeting.id, { name: currentUser.name });
      }
    } catch {
      // Ignore leave error and still navigate out
    }
    onLeaveRoom();
  };

  const handleEndMeeting = async () => {
    if (!meeting?.id || isEnding) return;
    setError('');
    setIsEnding(true);
    stopSpeechRecognition();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }

    try {
      const data = await endMeetingSession(meeting.id, { autoProcess: true });
      onMeetingEnded(data.meeting);
    } catch (err) {
      setError(err.message || 'Failed to end meeting.');
      setIsEnding(false);
    }
  };

  if (!meeting) {
    return (
      <div className="py-12 text-center">
        <p className="text-slate-400">No active meeting selected.</p>
        <Button className="mt-4" onClick={onLeaveRoom}>
          Return to Workspace
        </Button>
      </div>
    );
  }

  const events = meeting.participantEvents || [];
  const activeInRoom = events.filter((p) => p.isActive);
  const presentList = events.filter((p) => p.status === 'present');
  const waitingList = events.filter((p) => p.status !== 'present');
  const speakerOptions = Array.from(
    new Set([
      ...(currentUser?.name ? [currentUser.name] : []),
      ...(meeting.actualAttendees || []),
      ...(meeting.expectedAttendees || []),
    ]),
  );

  return (
    <div className="space-y-4">
      {/* Top Live Room Bar */}
      <div className="glass-card rounded-2xl px-5 py-4 border border-slate-800/90 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="emerald" size="sm" dot>
              <Radio className="w-3 h-3 mr-1" />
              LIVE MEETING
            </Badge>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-surface-900 border border-slate-700 hover:border-brand-500/50 font-mono text-xs text-brand-300 cursor-pointer"
              title="Click to copy room code"
            >
              {meeting.roomCode}
              {copiedCode ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <Copy className="w-3 h-3 text-slate-400" />
              )}
            </button>
            <span className="text-xs font-mono text-slate-400">{meeting.projectId}</span>
          </div>

          <h2 className="text-lg md:text-xl font-bold text-white truncate">{meeting.title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="px-3.5 py-2 rounded-xl bg-surface-900/90 border border-slate-800 flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-emerald-400" />
            <div className="text-xs">
              <div className="text-slate-400">
                Started {formatShortTime(meeting.startedAt)}
              </div>
              <div className="font-mono font-bold text-white">
                {formatDuration(elapsedSeconds)}
              </div>
            </div>
          </div>

          <Button size="sm" variant="secondary" onClick={handleRefreshRoom}>
            Sync Room
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}

      {mediaNotice && (
        <Alert variant="info" onClose={() => setMediaNotice('')}>
          {mediaNotice}
        </Alert>
      )}

      {/* Main Meeting Grid: Stage + Transcript Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Video/Participant Stage + Attendance Roster */}
        <div className="xl:col-span-7 space-y-5">
          {/* Participant Grid */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800/90">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Users className="w-4 h-4 text-brand-400" />
                <span>In Room Now ({activeInRoom.length})</span>
              </div>
              <span className="text-xs text-slate-400">
                {presentList.length} of {meeting.expectedAttendees?.length || 0} invited attended
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(activeInRoom.length > 0 ? activeInRoom : presentList).map((participant) => {
                const isSelf =
                  currentUser?.name &&
                  participant.name.toLowerCase() === currentUser.name.toLowerCase();
                return (
                  <div
                    key={participant.name}
                    className={`relative rounded-2xl overflow-hidden aspect-video bg-gradient-to-br from-surface-900 to-surface-950 border flex flex-col items-center justify-center p-4 ${
                      isSelf ? 'border-brand-500/50' : 'border-slate-800'
                    }`}
                  >
                    {isSelf && isCamOn ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-brand-600/20 border-2 border-brand-500/40 text-brand-200 font-bold text-lg flex items-center justify-center shadow-lg">
                        {getInitials(participant.name)}
                      </div>
                    )}

                    {/* Nameplate */}
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-surface-950/80 backdrop-blur border border-white/10">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {participant.name} {isSelf ? '(You)' : ''}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {participant.role || 'Participant'} · Joined {formatShortTime(participant.joinedAt)}
                        </div>
                      </div>
                      {isSelf && isMicOn ? (
                        <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {interimCaption && (
              <div className="mt-4 px-4 py-2.5 rounded-xl bg-brand-950/60 border border-brand-500/30 text-xs text-brand-100 flex items-center gap-2">
                <Captions className="w-4 h-4 text-brand-400 shrink-0" />
                <span className="font-semibold">{speakerName}:</span>
                <span className="italic">{interimCaption}</span>
              </div>
            )}
          </div>

          {/* Live Attendance Tracking Panel */}
          <div className="glass-card rounded-2xl p-5 border border-slate-800/90">
            <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-400" />
              Live Attendance Roster
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                  Present ({presentList.length})
                </div>
                {presentList.map((p) => (
                  <div
                    key={p.name}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{p.name}</div>
                      <div className="text-[11px] text-slate-400">
                        Joined {formatShortTime(p.joinedAt)}
                        {!p.isActive && p.leftAt ? ` · Left ${formatShortTime(p.leftAt)}` : ''}
                      </div>
                    </div>
                    <Badge variant={p.isActive ? 'emerald' : 'slate'} size="sm">
                      {p.isActive ? 'In Call' : 'Attended'}
                    </Badge>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                  Waiting / Not Joined Yet ({waitingList.length})
                </div>
                {waitingList.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2">All invited participants have joined.</p>
                ) : (
                  waitingList.map((p) => (
                    <div
                      key={p.name}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface-900/70 border border-slate-800 text-xs"
                    >
                      <div>
                        <div className="font-medium text-slate-200">{p.name}</div>
                        <div className="text-[11px] text-slate-500">{p.role || 'Invited'}</div>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                        <UserMinus className="w-3 h-3" />
                        Pending
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Transcript & Discussion Capture */}
        <div className="xl:col-span-5 flex flex-col glass-card rounded-2xl border border-slate-800/90 overflow-hidden min-h-[480px] max-h-[680px]">
          <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <MessageSquareText className="w-4 h-4 text-brand-400" />
                Live Transcript &amp; Discussion
              </h3>
              <p className="text-[11px] text-slate-400">
                Captured automatically via voice captions or speaker notes
              </p>
            </div>
            {(meeting.transcriptEntries?.length || 0) === 0 && (
              <Button
                size="sm"
                variant="ghost"
                icon={Sparkles}
                onClick={handleLoadQuickDialogue}
                disabled={isSendingLine}
              >
                Sample Lines
              </Button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface-950/40">
            {(meeting.transcriptEntries || []).length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 py-12 space-y-2">
                <MessageSquareText className="w-8 h-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">No discussion captured yet</p>
                <p className="text-xs text-slate-400 max-w-xs">
                  Enable <strong>Live Voice Captions</strong> or type speaker statements below. Everything logged here becomes the meeting transcript for summary extraction.
                </p>
              </div>
            ) : (
              meeting.transcriptEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="p-3 rounded-xl bg-surface-900/80 border border-slate-800/80 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-brand-300">{entry.speaker}</span>
                    <div className="flex items-center gap-2 text-slate-500">
                      <span className="uppercase text-[10px]">{entry.source}</span>
                      <span>{formatShortTime(entry.timestamp)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">{entry.text}</p>
                </div>
              ))
            )}
            <div ref={transcriptBottomRef} />
          </div>

          {/* Add Transcript Line Form */}
          <form onSubmit={handleSendLine} className="p-4 border-t border-slate-800/80 bg-surface-900/60 space-y-2.5">
            <div className="flex items-center gap-2">
              <label htmlFor="transcript-speaker" className="text-[11px] font-semibold text-slate-400 shrink-0">
                Speaker:
              </label>
              <select
                id="transcript-speaker"
                value={speakerName}
                onChange={(e) => setSpeakerName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg glass-input text-xs"
              >
                {speakerOptions.map((name) => (
                  <option key={name} value={name} className="bg-surface-900 text-white">
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Transcript statement"
                placeholder="Type what was discussed, decided, or assigned..."
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl glass-input text-xs"
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                icon={Send}
                loading={isSendingLine}
              >
                Log
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* Bottom Meeting Controls Bar */}
      <div className="glass-card rounded-2xl px-5 py-4 border border-slate-800/90 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant={isCaptionsOn || isMicOn ? 'primary' : 'secondary'}
            size="sm"
            icon={isCaptionsOn || isMicOn ? Mic : MicOff}
            onClick={toggleLiveCaptions}
          >
            {isCaptionsOn ? 'Captions Active' : 'Voice Captions'}
          </Button>
          <Button
            variant={isCamOn ? 'primary' : 'secondary'}
            size="sm"
            icon={isCamOn ? Video : VideoOff}
            onClick={toggleCamera}
          >
            {isCamOn ? 'Camera On' : 'Camera Off'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            icon={PhoneOff}
            onClick={handleLeave}
            disabled={isEnding}
          >
            Leave Room
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={StopCircle}
            loading={isEnding}
            onClick={handleEndMeeting}
          >
            End Meeting &amp; Collect Summary
          </Button>
        </div>
      </div>
    </div>
  );
}
