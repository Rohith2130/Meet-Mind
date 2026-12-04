"""Strands Agents SDK tool for project context retrieval."""

from __future__ import annotations

import json
from typing import Any

from strands import tool

from app.services.context_retrieval_service import ContextRetrievalService


_service = ContextRetrievalService()


def set_default_retrieval_service(service: ContextRetrievalService) -> None:
    """Allow overriding the default service instance for tests or configuration."""
    global _service
    _service = service


@tool
def get_project_context(project_id: str, meeting_id: str, query: str | None = None) -> str:
    """Retrieve grounded project context combining MongoDB state, Qdrant semantic memory, and meeting context.

    Args:
        project_id: The identifier of the project (e.g. 'project-meetmind-alpha').
        meeting_id: The current meeting identifier (e.g. 'meeting-002').
        query: Optional semantic search query to guide previous meeting memory retrieval.

    Returns:
        A JSON string containing currentProjectState, relevantPreviousMeetings, and currentMeetingContext.
    """
    retrieved = _service.retrieve_context(
        project_id=project_id,
        meeting_id=meeting_id,
        query=query,
    )
    return json.dumps(retrieved.model_dump(by_alias=True), indent=2)
