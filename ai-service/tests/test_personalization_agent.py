import json
import sys
import unittest
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.agents.personalization_agent import (  # noqa: E402
    DeterministicMockPersonalizationProvider,
    PersonalizationAgent,
)
from app.main import app  # noqa: E402
from app.schemas.personalization import (  # noqa: E402
    PersonalizationInput,
    PersonalizedSummary,
)
from app.tools.personalization_tools import (  # noqa: E402
    get_personalized_meeting_summary,
    set_default_personalization_agent,
)


class PersonalizationAgentTests(unittest.TestCase):
    def setUp(self):
        self.provider = DeterministicMockPersonalizationProvider()
        self.agent = PersonalizationAgent(provider=self.provider)
        set_default_personalization_agent(self.agent)

    def test_present_user_receives_focused_recap_and_action_items(self):
        priya_input = PersonalizationInput(
            user={"userId": "user-priya", "name": "Priya Nair", "role": "Frontend Engineer"},
            meetingId="meeting-001",
            projectId="project-meetmind-alpha",
            meetingTitle="Authentication delivery planning",
            meetingDate="2026-09-01T09:00:00Z",
            attended=True,
            meetingContext={
                "title": "Authentication delivery planning",
                "tasks": [
                    {
                        "title": "Login and account screens",
                        "assignee": "Priya Nair",
                        "status": "assigned",
                        "deadline": None,
                    },
                    {
                        "title": "Authentication API",
                        "assignee": "Rahul Mehta",
                        "status": "assigned",
                        "deadline": "2026-09-08",
                    },
                ],
                "decisions": [{"summary": "Release date confirmed for September 18."}],
                "dependencies": [
                    {
                        "blocked_task": "Frontend authentication integration",
                        "blocking_task": "Authentication API",
                    }
                ],
            },
            projectState={"projectId": "project-meetmind-alpha", "activeTasks": []},
            userTasks=[{"title": "Login and account screens", "status": "assigned"}],
            dependencyAnalysis={
                "blockedTasks": [
                    {
                        "title": "Frontend authentication integration",
                        "assignee": "Priya Nair",
                        "blockingPrerequisites": [{"title": "Authentication API"}],
                    }
                ]
            },
        )

        summary = self.agent.personalize_for_user(priya_input)

        self.assertIsInstance(summary, PersonalizedSummary)
        self.assertEqual(summary.user_id, "user-priya")
        self.assertEqual(summary.meeting_id, "meeting-001")

        # Check action items
        self.assertEqual(len(summary.action_items), 1)
        self.assertEqual(summary.action_items[0]["title"], "Login and account screens")

        # Check relevant decisions
        self.assertTrue(any("September 18" in d for d in summary.relevant_decisions))

        # Check blocked tasks
        self.assertTrue(len(summary.blocked_tasks) > 0)
        self.assertIn("Authentication API", summary.blocked_tasks[0]["blockingPrerequisites"])

        # Check summary tone for attendee
        self.assertIn("Priya Nair", summary.summary)
        self.assertIn("recap", summary.summary.lower())

    def test_absent_user_receives_clear_explanation_of_missed_meeting_and_impact(self):
        omar_input = PersonalizationInput(
            user={"userId": "user-omar", "name": "Omar Khan", "role": "QA Engineer"},
            meetingId="meeting-002",
            projectId="project-meetmind-alpha",
            meetingTitle="Authentication status and release risk review",
            meetingDate="2026-09-09T09:00:00Z",
            attended=False,  # Omar was absent
            meetingContext={
                "title": "Authentication status and release risk review",
                "tasks": [
                    {
                        "title": "Authentication API",
                        "assignee": "Rahul Mehta",
                        "status": "incomplete",
                        "deadline": "2026-09-11",
                    }
                ],
                "decisions": [{"summary": "Release delayed to September 23."}],
                "changes": [
                    {"field": "authentication_deadline", "current_value": "Friday, September 11"},
                    {"field": "release_date", "current_value": "Wednesday, September 23"},
                ],
                "dependencies": [
                    {
                        "blocked_task": "Frontend authentication integration",
                        "blocking_task": "Authentication API",
                    }
                ],
            },
            projectState={"projectId": "project-meetmind-alpha", "activeTasks": []},
            userTasks=[],
            dependencyAnalysis={
                "blockedTasks": [],
                "affectedTasks": [
                    {"title": "Regression Testing", "impactType": "indirect", "assignee": "Omar Khan"}
                ],
            },
        )

        summary = self.agent.personalize_for_user(omar_input)

        self.assertEqual(summary.user_id, "user-omar")
        # For an absent user, narrative explicitly says they missed the meeting
        self.assertIn("you missed", summary.summary.lower())
        self.assertIn("what was discussed", summary.summary.lower())

        # Relevant decisions include delayed release
        self.assertTrue(any("September 23" in d for d in summary.relevant_decisions))

        # Changed deadlines
        self.assertTrue(len(summary.deadline_changes) >= 1)
        deadline_values = [dc["newDeadline"] for dc in summary.deadline_changes]
        self.assertTrue(any("September" in d for d in deadline_values))

    def test_generate_meeting_personalizations_processes_all_participants(self):
        summaries = self.agent.generate_meeting_personalizations(
            project_id="project-meetmind-alpha",
            meeting_id="meeting-001",
        )

        self.assertEqual(len(summaries), 4)
        user_ids = {s.user_id for s in summaries}
        self.assertIn("user-rahul", user_ids)
        self.assertIn("user-priya", user_ids)
        self.assertIn("user-elena", user_ids)
        self.assertIn("user-omar", user_ids)

        # Verify Rahul's summary has authentication action item
        rahul_summary = next(s for s in summaries if s.user_id == "user-rahul")
        self.assertTrue(any("Authentication" in ai["title"] for ai in rahul_summary.action_items))

    def test_strands_personalization_tool(self):
        output = get_personalized_meeting_summary(
            user_id="user-priya",
            meeting_id="meeting-001",
            project_id="project-meetmind-alpha",
        )
        self.assertIsInstance(output, str)
        data = json.loads(output)
        self.assertEqual(data["userId"], "user-priya")
        self.assertEqual(data["meetingId"], "meeting-001")
        self.assertIn("summary", data)
        self.assertIn("relevantDecisions", data)
        self.assertIn("actionItems", data)
        self.assertIn("deadlineChanges", data)
        self.assertIn("blockedTasks", data)

    def test_fastapi_personalize_meeting_endpoint(self):
        client = TestClient(app)
        response = client.post(
            "/personalize-meeting",
            json={
                "projectId": "project-meetmind-alpha",
                "meetingId": "meeting-001",
                "targetUserIds": ["user-rahul", "user-priya"],
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["meetingId"], "meeting-001")
        self.assertEqual(len(body["summaries"]), 2)


if __name__ == "__main__":
    unittest.main()
