import sys
import unittest
from pathlib import Path


AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.services.meeting_fixture_loader import (  # noqa: E402
    FIXTURE_DIRECTORY,
    load_meeting_fixture,
    normalize_meeting,
)


class MeetingFixtureLoaderTests(unittest.TestCase):
    def test_each_fixture_loads_to_a_normalized_meeting(self):
        fixture_names = sorted(path.stem for path in FIXTURE_DIRECTORY.glob("*.json"))

        self.assertEqual(
            fixture_names,
            [
                "meeting-1-auth-planning",
                "meeting-2-auth-delay",
                "meeting-3-auth-complete",
                "meeting-4-llm-agent-gateway",
                "meeting-5-websocket-streaming",
                "meeting-6-security-token-rotation",
            ],
        )

        meetings = [load_meeting_fixture(name) for name in fixture_names]

        self.assertEqual(
            [meeting["meetingId"] for meeting in meetings],
            [
                "meeting-001",
                "meeting-002",
                "meeting-003",
                "meeting-004",
                "meeting-005",
                "meeting-006",
            ],
        )
        self.assertTrue(all(meeting["projectId"] == "project-meetmind-alpha" for meeting in meetings))
        self.assertTrue(all(meeting["date"].endswith("Z") for meeting in meetings))
        self.assertTrue(all(meeting["transcript"] for meeting in meetings))
        self.assertTrue(
            all(
                segment["speaker"] in meeting["speakerNames"]
                for meeting in meetings
                for segment in meeting["transcript"]
            )
        )

    def test_loader_accepts_a_filename_stem(self):
        meeting = load_meeting_fixture("meeting-1-auth-planning")

        self.assertEqual(meeting["title"], "Authentication delivery planning")
        self.assertEqual(meeting["attendees"][0]["name"], "Rahul Mehta")

    def test_normalizer_rejects_unknown_transcript_speakers(self):
        with self.assertRaisesRegex(ValueError, "not declared in speakerNames"):
            normalize_meeting(
                {
                    "meetingId": "meeting-invalid",
                    "projectId": "project-alpha",
                    "title": "Invalid fixture",
                    "date": "2026-09-01T09:00:00Z",
                    "participants": [],
                    "attendees": [],
                    "speakerNames": ["Known Person"],
                    "transcript": [
                        {"timestamp": "00:00:01", "speaker": "Unknown Person", "text": "Hello"}
                    ],
                }
            )


if __name__ == "__main__":
    unittest.main()
