import os
import sys
import unittest
from pathlib import Path


AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.agents.meeting_intelligence_agent import (  # noqa: E402
    DeterministicMockMeetingProvider,
    GeminiMeetingIntelligenceProvider,
    MeetingIntelligenceAgent,
)
from app.schemas.meeting_analysis import MeetingAnalysis, NormalizedMeeting  # noqa: E402
from app.services.meeting_fixture_loader import load_meeting_fixture  # noqa: E402


class MeetingIntelligenceAgentTests(unittest.TestCase):
    def setUp(self):
        self.agent = MeetingIntelligenceAgent(provider=DeterministicMockMeetingProvider())

    def test_mock_provider_returns_valid_structured_output(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))

        result = self.agent.analyze(meeting)

        self.assertIsInstance(result, MeetingAnalysis)
        self.assertEqual(result.meeting_id, "meeting-001")
        self.assertEqual(result.project_id, "project-meetmind-alpha")
        self.assertTrue(result.summary)

    def test_extracts_task_owner_deadline_decision_and_dependency(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))

        result = self.agent.analyze(meeting)

        authentication_task = next(task for task in result.tasks if task.assignee == "Rahul Mehta")
        self.assertEqual(authentication_task.deadline, "Tuesday, September 8")
        self.assertEqual(authentication_task.source_type, "explicit")
        self.assertEqual(authentication_task.evidence.speaker, "Rahul Mehta")
        self.assertTrue(any("September 18" in decision.summary for decision in result.decisions))
        self.assertEqual(len(result.dependencies), 1)
        self.assertEqual(result.dependencies[0].blocked_task, "Frontend authentication integration")
        self.assertEqual(result.dependencies[0].blocking_task, "Authentication API")

    def test_extracts_delay_risk_and_important_changes(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-2-auth-delay"))

        result = self.agent.analyze(meeting)

        self.assertTrue(any(task.deadline == "Friday, September 11" for task in result.tasks))
        self.assertTrue(any("September 23" in decision.summary for decision in result.decisions))
        self.assertEqual(len(result.dependencies), 1)
        self.assertTrue(result.risks)
        self.assertEqual({change.field for change in result.changes}, {"authentication_deadline", "release_date"})

    def test_does_not_fabricate_missing_assignment_or_deadline(self):
        meeting = NormalizedMeeting.model_validate(
            {
                "meetingId": "meeting-no-actions",
                "projectId": "project-meetmind-alpha",
                "title": "Discussion only",
                "date": "2026-09-20T09:00:00Z",
                "participants": [{"userId": "user-elena", "name": "Elena Rodriguez"}],
                "attendees": [{"userId": "user-elena", "name": "Elena Rodriguez"}],
                "speakerNames": ["Elena Rodriguez"],
                "transcript": [
                    {"timestamp": "00:00:01", "speaker": "Elena Rodriguez", "text": "We discussed API documentation."}
                ],
            }
        )

        result = self.agent.analyze(meeting)

        self.assertEqual(result.tasks, [])
        self.assertEqual(result.decisions, [])
        self.assertEqual(result.deadlines, [])
        self.assertEqual(result.dependencies, [])
        self.assertEqual(result.risks, [])
        self.assertEqual(result.changes, [])

    def test_llm_agent_gateway_scenario_extractions(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-4-llm-agent-gateway"))

        result = self.agent.analyze(meeting)

        self.assertEqual(result.meeting_id, "meeting-004")
        self.assertEqual(result.project_id, "project-meetmind-alpha")
        self.assertTrue(result.tasks)
        self.assertTrue(any("gateway" in task.description.lower() or "fallback" in task.description.lower() for task in result.tasks))
        self.assertTrue(result.dependencies)
        self.assertTrue(result.decisions)

    def test_websocket_streaming_scenario_extractions(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-5-websocket-streaming"))

        result = self.agent.analyze(meeting)

        self.assertEqual(result.meeting_id, "meeting-005")
        self.assertTrue(result.risks)
        self.assertTrue(any("risk" in r.description.lower() for r in result.risks))

    def test_security_token_rotation_scenario_extractions(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-6-security-token-rotation"))

        result = self.agent.analyze(meeting)

        self.assertEqual(result.meeting_id, "meeting-006")
        self.assertTrue(result.summary)

    def test_real_gemini_provider_requires_a_key_before_importing_or_calling_gemini(self):
        original_key = os.environ.pop("GEMINI_API_KEY", None)
        try:
            meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))
            with self.assertRaisesRegex(RuntimeError, "GEMINI_API_KEY"):
                GeminiMeetingIntelligenceProvider().analyze(meeting)
        finally:
            if original_key is not None:
                os.environ["GEMINI_API_KEY"] = original_key


if __name__ == "__main__":
    unittest.main()
