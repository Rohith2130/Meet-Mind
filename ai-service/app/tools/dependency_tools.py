"""Strands Agents SDK tool for deterministic dependency intelligence."""

from __future__ import annotations

import json

from strands import tool

from app.services.context_retrieval_service import ContextRetrievalService
from app.services.dependency_intelligence_service import analyze_dependencies


@tool
def get_dependency_analysis(project_id: str, meeting_id: str) -> str:
    """Deterministically analyze project task dependencies, blocked tasks, reachability, and risks.

    Does not use an LLM for graph traversal; all dependency reachability,
    blocked/unblocked transitions, and impact paths are calculated deterministically.

    Args:
        project_id: Project identifier (e.g. 'project-meetmind-alpha').
        meeting_id: Current meeting identifier (e.g. 'meeting-002').

    Returns:
        A JSON string containing blockedTasks, unblockedTasks, affectedTasks, and risks.
    """
    retrieval = ContextRetrievalService()
    context = retrieval.retrieve_context(project_id=project_id, meeting_id=meeting_id)

    meeting_ctx = context.current_meeting_context
    state_ctx = context.current_project_state

    # Combine tasks and dependencies from meeting and state
    tasks = state_ctx.get("activeTasks", []) + meeting_ctx.get("tasks", [])
    dependencies = state_ctx.get("dependencies", []) + meeting_ctx.get("dependencies", [])

    analysis = analyze_dependencies(tasks=tasks, dependencies=dependencies)
    analysis["projectId"] = project_id
    analysis["meetingId"] = meeting_id

    return json.dumps(analysis, indent=2)
