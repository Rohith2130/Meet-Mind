import sys
import unittest
from pathlib import Path


AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.schemas.meeting_analysis import NormalizedMeeting  # noqa: E402
from app.services.meeting_fixture_loader import load_meeting_fixture  # noqa: E402
from app.services.meeting_memory_service import (  # noqa: E402
    DeterministicMockEmbeddingProvider,
    InMemoryVectorStore,
    searchMeetingMemory,
    storeMeetingMemory,
)


class MeetingMemoryServiceTests(unittest.TestCase):
    def setUp(self):
        self.embedding_provider = DeterministicMockEmbeddingProvider()
        self.vector_store = InMemoryVectorStore()

    def test_storage_creates_attributable_chunks_with_required_metadata(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))

        chunks = storeMeetingMemory(meeting, self.embedding_provider, self.vector_store)

        self.assertEqual(len(chunks), len(meeting.transcript))
        self.assertEqual(len(self.vector_store.points), len(meeting.transcript))
        metadata = chunks[0].metadata
        self.assertEqual(metadata["meetingId"], "meeting-001")
        self.assertEqual(metadata["projectId"], "project-meetmind-alpha")
        self.assertEqual(metadata["date"], "2026-09-01T09:00:00Z")
        self.assertEqual(metadata["speaker"], "Elena Rodriguez")
        self.assertEqual(metadata["topic"], "Authentication delivery planning")
        self.assertIn("authentication", metadata["text"])

    def test_repeated_storage_is_idempotent(self):
        meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))

        first_chunks = storeMeetingMemory(meeting, self.embedding_provider, self.vector_store)
        second_chunks = storeMeetingMemory(meeting, self.embedding_provider, self.vector_store)

        self.assertEqual([chunk.chunk_id for chunk in first_chunks], [chunk.chunk_id for chunk in second_chunks])
        self.assertEqual(len(self.vector_store.points), len(meeting.transcript))

    def test_search_returns_relevant_chunks_only_for_the_requested_project(self):
        alpha_meeting = NormalizedMeeting.model_validate(load_meeting_fixture("meeting-1-auth-planning"))
        other_project = alpha_meeting.model_copy(
            update={"meeting_id": "meeting-other", "project_id": "project-other"}
        )
        storeMeetingMemory(alpha_meeting, self.embedding_provider, self.vector_store)
        storeMeetingMemory(other_project, self.embedding_provider, self.vector_store)

        results = searchMeetingMemory(
            "I will own the authentication API token refresh flow and session middleware",
            "project-meetmind-alpha",
            2,
            self.embedding_provider,
            self.vector_store,
        )

        self.assertEqual(len(results), 2)
        self.assertTrue(all(result["metadata"]["projectId"] == "project-meetmind-alpha" for result in results))
        self.assertIn("Rahul Mehta", results[0]["text"])

    def test_search_validates_query_project_and_limit(self):
        with self.assertRaisesRegex(ValueError, "query"):
            searchMeetingMemory(" ", "project-meetmind-alpha", 1, self.embedding_provider, self.vector_store)
        with self.assertRaisesRegex(ValueError, "projectId"):
            searchMeetingMemory("authentication", " ", 1, self.embedding_provider, self.vector_store)
        with self.assertRaisesRegex(ValueError, "limit"):
            searchMeetingMemory("authentication", "project-meetmind-alpha", 0, self.embedding_provider, self.vector_store)


if __name__ == "__main__":
    unittest.main()
