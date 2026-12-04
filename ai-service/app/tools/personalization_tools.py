"""Strands Agents SDK tool for personalized meeting summaries."""

from __future__ import annotations

import json

from strands import tool

from app.agents.personalization_agent import (
    DeterministicMockPersonalizationProvider,
    PersonalizationAgent,
)


_agent = PersonalizationAgent(provider=DeterministicMockPersonalizationProvider())


def set_default_personalization_agent(agent: PersonalizationAgent) -> None:
    """Allow injecting custom personalization agent or provider during tests."""
    global _agent
    _agent = agent


@tool
def get_personalized_meeting_summary(user_id: str, meeting_id: str, project_id: str) -> str:
    """Generate a personalized meeting summary for a specific user.

    Explains outcomes tailored to the user's role and attendance (whether they
    attended or were absent), including decisions, action items, deadline changes,
    and blocked dependencies.

    Args:
        user_id: The target user's identifier (e.g. 'user-priya', 'user-omar').
        meeting_id: The meeting identifier (e.g. 'meeting-001', 'meeting-002').
        project_id: The project identifier (e.g. 'project-meetmind-alpha').

    Returns:
        JSON string containing the structured personalized summary.
    """
    summaries = _agent.generate_meeting_personalizations(
        project_id=project_id,
        meeting_id=meeting_id,
        target_user_ids=[user_id],
    )
    if summaries:
        return json.dumps(summaries[0].model_dump(by_alias=True), indent=2)

    return json.dumps({"error": f"User '{user_id}' not found for meeting '{meeting_id}'."})
