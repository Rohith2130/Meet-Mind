"""Integration tests for the Phase 12 Meeting Intelligence process API and dynamic ingestion."""

import json
import sys
import unittest
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from fastapi.testclient import TestClient

from app.main import app
from app.pipeline import (
    MeetingIntelligencePipeline,
    normalize_frontend_meeting_payload,
    parse_raw_transcript,
)
from app.schemas.meeting_analysis import NormalizedMeeting


class MeetingProcessApiTests(unittest.TestCase):
    """Tests for the Phase 12 process API and dynamic meeting pipeline execution."""

    def setUp(self):
        self.client = TestClient(app)
        self.sample_payload = {
            "company": {
                "name": "Acme Technologies",
            },
            "employees": [
                {
                    "name": "Rahul Sharma",
                    "email": "rahul@acme.com",
                    "role": "Backend Developer",
                },
                {
                    "name": "Priya Reddy",
                    "email": "priya@acme.com",
                    "role": "Frontend Developer",
                },
                {
                    "name": "Arjun Kumar",
                    "email": "arjun@acme.com",
                    "role": "Project Manager",
                },
            ],
            "meeting": {
                "title": "Payment Platform Sprint Meeting",
                "projectId": "project-payment-v1",
                "expectedAttendees": ["Rahul Sharma", "Priya Reddy", "Arjun Kumar"],
                "actualAttendees": ["Rahul Sharma", "Priya Reddy"],
                "transcript": (
                    "Rahul Sharma: I will build the payment gateway API by Friday.\n"
                    "Priya Reddy: My frontend integration is blocked until Rahul exposes the endpoints."
                ),
            },
        }

    def test_parse_raw_transcript_extracts_speakers_and_timestamps(self):
        raw_text = (
            "Rahul Sharma: I will build the payment API by Friday.\n"
            "[00:01:30] Priya Reddy - Frontend integration is blocked until Rahul exposes the endpoints."
        )
        segments = parse_raw_transcript(
            raw_text, speaker_names=["Rahul Sharma", "Priya Reddy"]
        )

        self.assertEqual(len(segments), 2)
        self.assertEqual(segments[0].speaker, "Rahul Sharma")
        self.assertEqual(segments[0].timestamp, "00:00:00")
        self.assertIn("payment API", segments[0].text)

        self.assertEqual(segments[1].speaker, "Priya Reddy")
        self.assertEqual(segments[1].timestamp, "00:01:30")
        self.assertIn("Frontend integration is blocked", segments[1].text)

    def test_normalize_frontend_meeting_payload_produces_valid_normalized_meeting(self):
        meeting = normalize_frontend_meeting_payload(self.sample_payload)

        self.assertIsInstance(meeting, NormalizedMeeting)
        self.assertEqual(meeting.title, "Payment Platform Sprint Meeting")
        self.assertEqual(meeting.project_id, "project-payment-v1")
        self.assertEqual(len(meeting.participants), 3)
        self.assertEqual(len(meeting.attendees), 2)

        attendee_names = {a.name for a in meeting.attendees}
        self.assertIn("Rahul Sharma", attendee_names)
        self.assertIn("Priya Reddy", attendee_names)
        self.assertNotIn("Arjun Kumar", attendee_names)

    def test_pipeline_direct_process_dynamic_meeting(self):
        pipeline = MeetingIntelligencePipeline(live=False, dry_run=True)
        result = pipeline.process(self.sample_payload)

        self.assertEqual(result["title"], "Payment Platform Sprint Meeting")
        self.assertEqual(result["projectId"], "project-payment-v1")
        self.assertIn("attendeeInformation", result)

        att_info = result["attendeeInformation"]
        self.assertEqual(att_info["expectedAttendees"], ["Rahul Sharma", "Priya Reddy", "Arjun Kumar"])
        self.assertEqual(att_info["actualAttendees"], ["Rahul Sharma", "Priya Reddy"])
        self.assertEqual(att_info["absentAttendees"], ["Arjun Kumar"])

        self.assertEqual(len(result["absentUsers"]), 1)
        self.assertEqual(result["absentUsers"][0]["name"], "Arjun Kumar")

        self.assertIn("meetingSummary", result)
        self.assertIn("tasks", result)
        self.assertIn("decisions", result)
        self.assertIn("dependencies", result)
        self.assertIn("risks", result)
        self.assertIn("projectStateChanges", result)
        self.assertIn("jiraResults", result)
        self.assertIn("personalizedSummaries", result)
        self.assertIn("emailDeliveries", result)
        self.assertEqual(len(result["emailDeliveries"]), 1)
        self.assertEqual(result["emailDeliveries"][0]["recipient"], "arjun@acme.com")
        self.assertEqual(result["emailDeliveries"][0]["status"], "sent")
        self.assertIn("pipelineTrace", result)

    def test_fastapi_process_meeting_endpoint_returns_200_and_structured_results(self):
        response = self.client.post("/api/meetings/process", json=self.sample_payload)

        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(data["title"], "Payment Platform Sprint Meeting")
        self.assertEqual(data["projectId"], "project-payment-v1")
        self.assertEqual(data["company"]["name"], "Acme Technologies")

        # Absentee detection
        att_info = data["attendeeInformation"]
        self.assertEqual(att_info["absentAttendees"], ["Arjun Kumar"])
        self.assertEqual(data["absentUsers"][0]["name"], "Arjun Kumar")
        self.assertEqual(data["absentUsers"][0]["role"], "Project Manager")

        # Results sections
        self.assertTrue(isinstance(data["tasks"], list))
        self.assertTrue(isinstance(data["decisions"], list))
        self.assertTrue(isinstance(data["dependencies"], list))
        self.assertTrue(isinstance(data["risks"], list))
        self.assertTrue(isinstance(data["personalizedSummaries"], list))

        # Email deliveries
        self.assertIn("emailDeliveries", data)
        self.assertEqual(len(data["emailDeliveries"]), 1)
        self.assertEqual(data["emailDeliveries"][0]["recipient"], "arjun@acme.com")
        self.assertEqual(data["emailDeliveries"][0]["status"], "sent")

        # Check personalized summaries include recipients
        recipients = [s["userId"] for s in data["personalizedSummaries"]]
        self.assertIn("user-arjun-kumar", recipients)
        self.assertIn("user-rahul-sharma", recipients)

    def test_fastapi_process_meeting_works_with_fixture_name_input(self):
        response = self.client.post(
            "/api/meetings/process",
            json={"meeting": {"title": "meeting-002"}},
        )

        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("Authentication", data["title"])
        self.assertIn("meetingSummary", data)


if __name__ == "__main__":
    unittest.main()
