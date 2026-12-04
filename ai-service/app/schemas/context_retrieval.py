"""Schemas for Phase 7 project context retrieval."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class RelevantMeetingMemory(BaseModel):
    """Semantic meeting chunk retrieved from Qdrant memory."""

    model_config = ConfigDict(populate_by_name=True)

    chunk_id: str = Field(alias="chunkId")
    meeting_id: str = Field(alias="meetingId")
    project_id: str = Field(alias="projectId")
    date: str | None = None
    speaker: str | None = None
    topic: str | None = None
    text: str
    score: float | None = None


class RetrievedContext(BaseModel):
    """Grounded project context returned to downstream agents."""

    model_config = ConfigDict(populate_by_name=True)

    current_project_state: dict[str, Any] = Field(
        default_factory=dict, alias="currentProjectState"
    )
    relevant_previous_meetings: list[dict[str, Any]] = Field(
        default_factory=list, alias="relevantPreviousMeetings"
    )
    current_meeting_context: dict[str, Any] = Field(
        default_factory=dict, alias="currentMeetingContext"
    )


class ContextRetrievalRequest(BaseModel):
    """Request contract for retrieving context for a meeting within a project."""

    model_config = ConfigDict(populate_by_name=True)

    project_id: str = Field(alias="projectId")
    meeting_id: str = Field(alias="meetingId")
    query: str | None = None
    limit: int = 5
