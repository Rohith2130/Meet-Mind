import json
import sys
import unittest
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.agents.meeting_intelligence_agent import (  # noqa: E402
    DeterministicMockMeetingProvider,
    MeetingIntelligenceAgent,
)
from app.main import app  # noqa: E402
from app.schemas.context_retrieval import RetrievedContext  # noqa: E402
from app.schemas.meeting_analysis import NormalizedMeeting  # noqa: E402
from app.services.context_retrieval_service import (  # noqa: E402
    ContextRetrievalService,
    InMemoryProjectStateProvider,
)
from app.services.meeting_fixture_loader import load_meeting_fixture  # noqa: E402
from app.services.meeting_memory_service import (  # noqa: E402
    DeterministicMockEmbeddingProvider,
    InMemoryVectorStore,
    storeMeetingMemory,
)
from app.tools.context_retrieval_tool import (  # noqa: E402
    get_project_context,
    set_default_retrieval_service,
)


class ContextRetrievalServiceTests(unittest.TestCase):
    def setUp(self):
        self.embedding_provider = DeterministicMockEmbeddingProvider()
        self.vector_store = InMemoryVectorStore()
        self.project_state_provider = InMemoryProjectStateProvider()
        self.analysis_provider = DeterministicMockMeetingProvider()
        self.agent = MeetingIntelligenceAgent(provider=self.analysis_provider)

        self.service = ContextRetrievalService(
            project_state_provider=self.project_state_provider,
            embedding_provider=self.embedding_provider,
            vector_store=self.vector_store,
            analysis_provider=self.analysis_provider,
        )
        set_default_retrieval_service(self.service)

    def test_meeting_2_retrieves_grounded_information_from_meeting_1(self):
        # 1. Ingest Meeting 1
        m1_dict = load_meeting_fixture("meeting-1-auth-planning")
        m1_normalized = NormalizedMeeting.model_validate(m1_dict)
        m1_analysis = self.agent.analyze(m1_normalized)

        # Store Meeting 1 memory chunks in Qdrant
        storeMeetingMemory(m1_normalized, self.embedding_provider, self.vector_store)

        # Persist Meeting 1 structured project state in MongoDB mock
        self.project_state_provider.set_project_state(
            "project-meetmind-alpha",
            {
                "projectId": "project-meetmind-alpha",
                "projectName": "MeetMind Alpha",
                "summary": m1_analysis.summary,
                "lastUpdatedFromMeeting": "meeting-001",
                "activeTasks": [
                    {
                        "id": "task-auth",
                        "title": "Authentication API, token refresh flow, and session middleware",
                        "assignee": "Rahul Mehta",
                        "deadline": "2026-09-08",
                        "status": "in_progress",
                        "dependsOn": [],
                    },
                    {
                        "id": "task-fe",
                        "title": "Login and account screens",
                        "assignee": "Priya Nair",
                        "deadline": None,
                        "status": "blocked",
                        "dependsOn": ["Authentication API, token refresh flow, and session middleware"],
                    },
                ],
                "decisions": [{"summary": "Release date confirmed for September 18.", "meeting": "meeting-001"}],
                "dependencies": [
                    {
                        "blocked_task": "Frontend authentication integration",
                        "blocking_task": "Authentication API",
                        "source_meeting": "meeting-001",
                    }
                ],
            },
        )

        # 2. Ingest Meeting 2 and retrieve context
        m2_dict = load_meeting_fixture("meeting-2-auth-delay")
        m2_normalized = NormalizedMeeting.model_validate(m2_dict)
        m2_analysis = self.agent.analyze(m2_normalized)

        context = self.service.retrieve_context(
            project_id="project-meetmind-alpha",
            meeting_id="meeting-002",
            current_meeting=m2_normalized,
            current_analysis=m2_analysis,
        )

        self.assertIsInstance(context, RetrievedContext)

        # Verify MongoDB structured project state reflects Meeting 1
        project_state = context.current_project_state
        self.assertEqual(project_state["projectId"], "project-meetmind-alpha")
        self.assertEqual(project_state["lastUpdatedFromMeeting"], "meeting-001")
        self.assertEqual(len(project_state["activeTasks"]), 2)
        auth_task = next(t for t in project_state["activeTasks"] if "Authentication" in t["title"])
        self.assertEqual(auth_task["assignee"], "Rahul Mehta")
        self.assertEqual(auth_task["deadline"], "2026-09-08")
        fe_task = next(t for t in project_state["activeTasks"] if "Login" in t["title"])
        self.assertEqual(fe_task["status"], "blocked")

        # Verify Qdrant semantic memory retrieved Meeting 1 context
        previous_meetings = context.relevant_previous_meetings
        self.assertTrue(len(previous_meetings) > 0)
        self.assertTrue(all(item["meetingId"] == "meeting-001" for item in previous_meetings))
        self.assertTrue(all(item["projectId"] == "project-meetmind-alpha" for item in previous_meetings))
        # Ensure speaker statements from Meeting 1 were retrieved
        retrieved_texts = " ".join(item["text"] for item in previous_meetings)
        self.assertIn("Rahul Mehta", retrieved_texts)
        self.assertIn("September 18", retrieved_texts)

        # Verify current meeting context reflects Meeting 2
        meeting_context = context.current_meeting_context
        self.assertEqual(meeting_context["meetingId"], "meeting-002")
        self.assertTrue(any(task["deadline"] == "Friday, September 11" for task in meeting_context["tasks"]))
        self.assertTrue(any("September 23" in d["summary"] for d in meeting_context["decisions"]))
        self.assertTrue(meeting_context["risks"])

    def test_meeting_3_retrieves_memory_from_both_previous_meetings(self):
        # Ingest Meeting 1 and Meeting 2 into memory
        m1 = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))
        m2 = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-2-auth-delay"))
        storeMeetingMemory(m1, self.embedding_provider, self.vector_store)
        storeMeetingMemory(m2, self.embedding_provider, self.vector_store)

        # Set project state following Meeting 2 (delay state)
        self.project_state_provider.set_project_state(
            "project-meetmind-alpha",
            {
                "projectId": "project-meetmind-alpha",
                "summary": "Authentication delayed to Sept 11, release delayed to Sept 23.",
                "lastUpdatedFromMeeting": "meeting-002",
                "activeTasks": [
                    {"title": "Authentication work", "assignee": "Rahul Mehta", "deadline": "2026-09-11", "status": "incomplete"},
                ],
                "decisions": [{"summary": "Release delayed to September 23.", "meeting": "meeting-002"}],
                "dependencies": [],
            },
        )

        m3 = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-3-auth-complete"))
        context = self.service.retrieve_context(
            project_id="project-meetmind-alpha",
            meeting_id="meeting-003",
            current_meeting=m3,
        )

        previous_meetings = context.relevant_previous_meetings
        meeting_ids = {item["meetingId"] for item in previous_meetings}
        self.assertIn("meeting-001", meeting_ids)
        self.assertNotIn("meeting-003", meeting_ids)
        self.assertEqual(context.current_project_state["lastUpdatedFromMeeting"], "meeting-002")
        self.assertEqual(context.current_meeting_context["meetingId"], "meeting-003")

    def test_retrieval_validates_required_arguments(self):
        with self.assertRaisesRegex(ValueError, "project_id"):
            self.service.retrieve_context(project_id="", meeting_id="meeting-001")
        with self.assertRaisesRegex(ValueError, "meeting_id"):
            self.service.retrieve_context(project_id="project-001", meeting_id="  ")

    def test_strands_tool_returns_formatted_json(self):
        # Setup memory and state
        m1 = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))
        storeMeetingMemory(m1, self.embedding_provider, self.vector_store)
        self.project_state_provider.set_project_state(
            "project-meetmind-alpha",
            {"projectId": "project-meetmind-alpha", "summary": "Initial planning."},
        )

        output = get_project_context(project_id="project-meetmind-alpha", meeting_id="meeting-002")
        self.assertIsInstance(output, str)
        parsed = json.loads(output)
        self.assertIn("currentProjectState", parsed)
        self.assertIn("relevantPreviousMeetings", parsed)
        self.assertIn("currentMeetingContext", parsed)

    def test_fastapi_retrieve_context_endpoint(self):
        client = TestClient(app)
        response = client.post(
            "/retrieve-context",
            json={"projectId": "project-meetmind-alpha", "meetingId": "meeting-002"},
        )
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertIn("currentProjectState", data)
        self.assertIn("relevantPreviousMeetings", data)
        self.assertIn("currentMeetingContext", data)


if __name__ == "__main__":
    unittest.main()
