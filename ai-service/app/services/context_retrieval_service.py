"""Context retrieval service combining MongoDB state, Qdrant semantic memory, and meeting context."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any, Protocol

from app.agents.meeting_intelligence_agent import (
    DeterministicMockMeetingProvider,
    MeetingAnalysisProvider,
)
from app.schemas.context_retrieval import RetrievedContext
from app.schemas.meeting_analysis import MeetingAnalysis, NormalizedMeeting
from app.services.meeting_fixture_loader import FIXTURE_DIRECTORY, load_meeting_fixture
from app.services.meeting_memory_service import (
    DeterministicMockEmbeddingProvider,
    EmbeddingProvider,
    InMemoryVectorStore,
    VectorStore,
    searchMeetingMemory,
)


class ProjectStateProvider(Protocol):
    """Interface for retrieving structured project state."""

    def get_project_state(self, project_id: str) -> dict[str, Any]:
        """Fetch project state dictionary by project ID."""


class HttpProjectStateProvider:
    """Production provider querying the Node.js backend REST API."""

    def __init__(self, backend_url: str | None = None) -> None:
        self._backend_url = (backend_url or os.getenv("BACKEND_URL", "http://localhost:3000")).rstrip("/")

    def get_project_state(self, project_id: str) -> dict[str, Any]:
        url = f"{self._backend_url}/api/projects/{project_id}/state"
        request = urllib.request.Request(url, headers={"Accept": "application/json"})
        try:
            with urllib.request.urlopen(request, timeout=5) as response:
                if response.status == 200:
                    return json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, OSError) as error:
            # Fallback to empty structured state if backend is temporarily unreachable
            return {
                "projectId": project_id,
                "projectName": None,
                "summary": "",
                "lastUpdatedFromMeeting": None,
                "activeTasks": [],
                "decisions": [],
                "dependencies": [],
                "warning": f"Unable to reach backend project state service: {error}",
            }
        return {"projectId": project_id, "activeTasks": [], "decisions": [], "dependencies": []}


class InMemoryProjectStateProvider:
    """Deterministic in-memory project state provider for offline unit tests."""

    def __init__(self, states: dict[str, dict[str, Any]] | None = None) -> None:
        self.states: dict[str, dict[str, Any]] = states or {}

    def set_project_state(self, project_id: str, state: dict[str, Any]) -> None:
        self.states[project_id] = state

    def get_project_state(self, project_id: str) -> dict[str, Any]:
        return self.states.get(
            project_id,
            {
                "projectId": project_id,
                "projectName": None,
                "summary": "",
                "lastUpdatedFromMeeting": None,
                "activeTasks": [],
                "decisions": [],
                "dependencies": [],
            },
        )


class ContextRetrievalService:
    """Service to assemble grounded context for downstream agents."""

    def __init__(
        self,
        project_state_provider: ProjectStateProvider | None = None,
        embedding_provider: EmbeddingProvider | None = None,
        vector_store: VectorStore | None = None,
        analysis_provider: MeetingAnalysisProvider | None = None,
    ) -> None:
        self.project_state_provider = project_state_provider or HttpProjectStateProvider()
        self.embedding_provider = embedding_provider or DeterministicMockEmbeddingProvider()
        self.vector_store = vector_store or InMemoryVectorStore()
        self.analysis_provider = analysis_provider or DeterministicMockMeetingProvider()

    def retrieve_context(
        self,
        project_id: str,
        meeting_id: str,
        query: str | None = None,
        limit: int = 5,
        current_meeting: NormalizedMeeting | dict[str, Any] | None = None,
        current_analysis: MeetingAnalysis | dict[str, Any] | None = None,
    ) -> RetrievedContext:
        """Combine MongoDB project state, Qdrant semantic memory, and current meeting analysis."""
        if not project_id or not project_id.strip():
            raise ValueError("project_id must not be empty.")
        if not meeting_id or not meeting_id.strip():
            raise ValueError("meeting_id must not be empty.")

        # 1. Fetch structured project state
        project_state = self.project_state_provider.get_project_state(project_id.strip())

        # 2. Resolve current meeting and analysis
        normalized_meeting = self._resolve_normalized_meeting(meeting_id, project_id, current_meeting)
        meeting_analysis = self._resolve_meeting_analysis(normalized_meeting, current_analysis)
        current_meeting_context = self._build_current_meeting_context(normalized_meeting, meeting_analysis)

        # 3. Formulate semantic memory search query
        search_query = self._build_search_query(query, normalized_meeting, meeting_analysis)

        # 4. Search semantic memory for relevant previous meetings
        relevant_previous_meetings = self._search_previous_meetings(
            project_id=project_id.strip(),
            current_meeting_id=meeting_id.strip(),
            search_query=search_query,
            limit=limit,
        )

        return RetrievedContext(
            currentProjectState=project_state,
            relevantPreviousMeetings=relevant_previous_meetings,
            currentMeetingContext=current_meeting_context,
        )

    def _resolve_normalized_meeting(
        self,
        meeting_id: str,
        project_id: str,
        current_meeting: NormalizedMeeting | dict[str, Any] | None,
    ) -> NormalizedMeeting | None:
        if current_meeting is not None:
            if isinstance(current_meeting, NormalizedMeeting):
                return current_meeting
            return NormalizedMeeting.model_validate(current_meeting)

        # Try to find a matching fixture in the fixtures directory
        try:
            for fixture_path in FIXTURE_DIRECTORY.glob("*.json"):
                with fixture_path.open(encoding="utf-8") as f:
                    data = json.load(f)
                    if data.get("meetingId") == meeting_id:
                        normalized = load_meeting_fixture(fixture_path.name)
                        return NormalizedMeeting.model_validate(normalized)
        except Exception:
            pass

        return None

    def _resolve_meeting_analysis(
        self,
        meeting: NormalizedMeeting | None,
        current_analysis: MeetingAnalysis | dict[str, Any] | None,
    ) -> MeetingAnalysis | None:
        if current_analysis is not None:
            if isinstance(current_analysis, MeetingAnalysis):
                return current_analysis
            return MeetingAnalysis.model_validate(current_analysis)

        if meeting is not None:
            return self.analysis_provider.analyze(meeting)

        return None

    def _build_current_meeting_context(
        self,
        meeting: NormalizedMeeting | None,
        analysis: MeetingAnalysis | None,
    ) -> dict[str, Any]:
        context: dict[str, Any] = {}
        if meeting:
            context["meetingId"] = meeting.meeting_id
            context["projectId"] = meeting.project_id
            context["title"] = meeting.title
            context["date"] = meeting.date
            context["participants"] = [p.model_dump(by_alias=True) for p in meeting.participants]
            context["attendees"] = [a.model_dump(by_alias=True) for a in meeting.attendees]

        if analysis:
            context["meetingId"] = context.get("meetingId") or analysis.meeting_id
            context["projectId"] = context.get("projectId") or analysis.project_id
            context["summary"] = analysis.summary
            context["tasks"] = [t.model_dump(by_alias=True) for t in analysis.tasks]
            context["decisions"] = [d.model_dump(by_alias=True) for d in analysis.decisions]
            context["deadlines"] = [dl.model_dump(by_alias=True) for dl in analysis.deadlines]
            context["dependencies"] = [dep.model_dump(by_alias=True) for dep in analysis.dependencies]
            context["risks"] = [r.model_dump(by_alias=True) for r in analysis.risks]
            context["changes"] = [c.model_dump(by_alias=True) for c in analysis.changes]

        return context

    def _build_search_query(
        self,
        query: str | None,
        meeting: NormalizedMeeting | None,
        analysis: MeetingAnalysis | None,
    ) -> str:
        if query and query.strip():
            return query.strip()

        query_parts: list[str] = []
        if meeting and meeting.title:
            query_parts.append(meeting.title)

        if analysis:
            if analysis.summary:
                query_parts.append(analysis.summary[:200])
            for task in analysis.tasks[:3]:
                query_parts.append(task.title)

        combined = " ".join(query_parts).strip()
        return combined or "meeting discussions and decisions"

    def _search_previous_meetings(
        self,
        project_id: str,
        current_meeting_id: str,
        search_query: str,
        limit: int,
    ) -> list[dict[str, Any]]:
        try:
            # Retrieve candidates with sufficient headroom to allow filtering current meeting
            matches = searchMeetingMemory(
                query=search_query,
                projectId=project_id,
                limit=limit * 3,
                embedding_provider=self.embedding_provider,
                vector_store=self.vector_store,
            )
        except Exception:
            return []

        # Filter out chunks from the current meeting so only previous meetings are returned
        previous_meetings: list[dict[str, Any]] = []
        for match in matches:
            meta = match.get("metadata", {})
            if meta.get("meetingId") == current_meeting_id:
                continue

            previous_meetings.append(
                {
                    "chunkId": match.get("id"),
                    "meetingId": meta.get("meetingId"),
                    "projectId": meta.get("projectId"),
                    "date": meta.get("date"),
                    "speaker": meta.get("speaker"),
                    "topic": meta.get("topic"),
                    "text": match.get("text", meta.get("text", "")),
                    "score": match.get("score"),
                }
            )
            if len(previous_meetings) >= limit:
                break

        return previous_meetings
