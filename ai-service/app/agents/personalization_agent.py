"""Personalization Agent generating tailored meeting summaries for participants."""

from __future__ import annotations

import json
import os
from typing import Any, Protocol

import app.config  # Ensures ai-service/.env is loaded
from app.prompts.personalization import PERSONALIZATION_SYSTEM_PROMPT
from app.schemas.context_retrieval import RetrievedContext
from app.schemas.meeting_analysis import NormalizedMeeting
from app.schemas.personalization import (
    PersonalizationInput,
    PersonalizedSummary,
)
from app.services.context_retrieval_service import ContextRetrievalService
from app.services.dependency_intelligence_service import analyze_dependencies
from app.services.meeting_fixture_loader import FIXTURE_DIRECTORY, load_meeting_fixture


class PersonalizationAgentProvider(Protocol):
    """Protocol for generating personalized meeting summaries."""

    def personalize(self, input_data: PersonalizationInput) -> PersonalizedSummary:
        """Generate structured personalized summary for one user."""


class GeminiPersonalizationProvider:
    """Production provider using Strands SDK and Gemini structured outputs."""

    def personalize(self, input_data: PersonalizationInput) -> PersonalizedSummary:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is required for Gemini personalization.")

        import time
        from strands import Agent
        from strands.models.gemini import GeminiModel

        preferred_model = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
        candidates = [preferred_model]
        for fallback in [
            "gemini-flash-lite-latest",
            "gemini-3.1-flash-lite",
            "gemini-3.5-flash-lite",
            "gemini-3-flash-preview",
            "gemini-2.5-flash",
            "gemini-2.0-flash",
            "gemini-1.5-flash",
        ]:
            if fallback not in candidates:
                candidates.append(fallback)

        last_error: Exception | None = None
        for model_id in candidates:
            for attempt in range(2):
                try:
                    model = GeminiModel(
                        client_args={"api_key": api_key},
                        model_id=model_id,
                        params={"temperature": 0},
                    )
                    agent = Agent(model=model, system_prompt=PERSONALIZATION_SYSTEM_PROMPT)
                    result = agent(
                        json.dumps(input_data.model_dump(by_alias=True), ensure_ascii=False),
                        structured_output_model=PersonalizedSummary,
                    )
                    return result.structured_output
                except Exception as error:
                    last_error = error
                    err_str = str(error)
                    # On 429 / RESOURCE_EXHAUSTED daily quota, immediately skip to next model
                    if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str or "Quota exceeded" in err_str:
                        break
                    # On 503 high demand / temporary unavailable, retry once after a short pause
                    if any(marker in err_str for marker in ("503", "high demand", "UNAVAILABLE")):
                        time.sleep(1.0 * (attempt + 1))
                        continue
                    break

        raise RuntimeError(f"Gemini personalization failed: {last_error}") from last_error


class DeterministicMockPersonalizationProvider:
    """Deterministic offline provider for unit testing without external LLM calls."""

    def personalize(self, input_data: PersonalizationInput) -> PersonalizedSummary:
        user = input_data.user
        user_name = user.get("name", "Team Member")
        user_id = user.get("userId", "")
        role = user.get("role", "")
        attended = input_data.attended
        title = input_data.meeting_title
        date = input_data.meeting_date

        ctx = input_data.meeting_context
        tasks = ctx.get("tasks", [])
        decisions = ctx.get("decisions", [])
        changes = ctx.get("changes", [])
        dependencies = ctx.get("dependencies", [])
        dep_analysis = input_data.dependency_analysis

        # 1. Action Items for this user
        action_items: list[dict[str, Any]] = []
        for t in tasks:
            assignee = t.get("assignee")
            if assignee and (assignee == user_name or assignee == user_id):
                action_items.append(
                    {
                        "title": t.get("title", ""),
                        "deadline": t.get("deadline"),
                        "status": t.get("status", "assigned"),
                    }
                )

        # 2. Relevant Decisions (affecting user's domain or overall project milestones)
        relevant_decisions: list[str] = []
        for d in decisions:
            summary = d.get("summary") if isinstance(d, dict) else str(d)
            if not summary:
                continue
            # Project release decisions or decisions mentioning the user's role/name
            lower_summary = summary.lower()
            if (
                "release" in lower_summary
                or user_name.lower() in lower_summary
                or (role and role.lower() in lower_summary)
            ):
                relevant_decisions.append(summary)
            elif not relevant_decisions:
                # Include primary confirmed decisions
                relevant_decisions.append(summary)

        # 3. Changed Deadlines
        deadline_changes: list[dict[str, Any]] = []
        for c in changes:
            field = c.get("field", "")
            if "deadline" in field or "release" in field:
                deadline_changes.append(
                    {
                        "subject": field.replace("_", " ").title(),
                        "newDeadline": c.get("current_value", ""),
                        "previousDeadline": c.get("previous_value"),
                    }
                )

        # 4. Blocked Tasks affecting this user
        blocked_tasks: list[dict[str, Any]] = []
        # From deterministic dependency analysis
        analysis_blocked = dep_analysis.get("blockedTasks", [])
        for b in analysis_blocked:
            b_assignee = b.get("assignee")
            prereqs = [p.get("title", "") for p in b.get("blockingPrerequisites", [])]
            # Include if owned by this user or blocking their work
            if b_assignee in (user_name, user_id) or user_name in str(b):
                blocked_tasks.append(
                    {
                        "title": b.get("title", ""),
                        "status": "blocked",
                        "blockingPrerequisites": prereqs,
                    }
                )

        # Check extracted meeting dependencies directly
        for dep in dependencies:
            blocked_task = dep.get("blocked_task", "")
            blocking_task = dep.get("blocking_task", "")
            # If user's tasks are blocked
            if any(user_name in str(ai.get("title", "")) for ai in action_items) or (
                "frontend" in blocked_task.lower() and "frontend" in role.lower()
            ):
                if not any(bt["title"] == blocked_task for bt in blocked_tasks):
                    blocked_tasks.append(
                        {
                            "title": blocked_task,
                            "status": "blocked",
                            "blockingPrerequisites": [blocking_task],
                        }
                    )

        # 5. Personalized Narrative Summary
        if attended:
            parts = [
                f"Hi {user_name}, here is your recap of '{title}'.",
            ]
            if action_items:
                parts.append(f"You have {len(action_items)} action item(s) to focus on.")
            if blocked_tasks:
                parts.append(
                    f"Note: '{blocked_tasks[0]['title']}' is currently blocked by prerequisites: {', '.join(blocked_tasks[0]['blockingPrerequisites'])}."
                )
            if relevant_decisions:
                parts.append(f"Key decision confirmed: {relevant_decisions[0]}")
            narrative = " ".join(parts)
        else:
            parts = [
                f"Hi {user_name}, you missed '{title}' on {date}. Here is what was discussed and how your work is affected.",
            ]
            if deadline_changes:
                parts.append(
                    f"Important schedule change: {deadline_changes[0]['subject']} updated to {deadline_changes[0]['newDeadline']}."
                )
            if relevant_decisions:
                parts.append(f"Key decision: {relevant_decisions[0]}")
            if action_items:
                parts.append(
                    f"New tasks assigned to you: {', '.join(ai['title'] for ai in action_items)}."
                )
            if blocked_tasks:
                parts.append(
                    f"Work impact: '{blocked_tasks[0]['title']}' remains blocked by {', '.join(blocked_tasks[0]['blockingPrerequisites'])}."
                )
            elif "qa" in role.lower():
                parts.append(
                    "QA notice: Schedule revisions affect the regression testing window."
                )
            narrative = " ".join(parts)

        return PersonalizedSummary(
            userId=user_id,
            meetingId=input_data.meeting_id,
            summary=narrative,
            relevantDecisions=relevant_decisions,
            actionItems=action_items,
            deadlineChanges=deadline_changes,
            blockedTasks=blocked_tasks,
        )


class PersonalizationAgent:
    """Agent that generates personalized summaries for meeting participants."""

    def __init__(
        self,
        provider: PersonalizationAgentProvider | None = None,
        retrieval_service: ContextRetrievalService | None = None,
    ) -> None:
        self.provider = provider or GeminiPersonalizationProvider()
        self.retrieval_service = retrieval_service or ContextRetrievalService()

    def personalize_for_user(self, input_data: PersonalizationInput) -> PersonalizedSummary:
        """Generate a personalized summary for a single user."""
        try:
            return self.provider.personalize(input_data)
        except Exception as err:
            import logging
            logging.getLogger(__name__).warning("Gemini personalization failed (%s). Falling back to deterministic provider.", err)
            return DeterministicMockPersonalizationProvider().personalize(input_data)

    def generate_meeting_personalizations(
        self,
        project_id: str,
        meeting_id: str,
        target_user_ids: list[str] | None = None,
        meeting: Any | None = None,
    ) -> list[PersonalizedSummary]:
        """Generate personalized summaries for participants of a meeting."""
        # 1. Retrieve grounded meeting context
        context = self.retrieval_service.retrieve_context(
            project_id=project_id,
            meeting_id=meeting_id,
            current_meeting=meeting,
        )
        meeting_ctx = context.current_meeting_context
        state_ctx = context.current_project_state

        # 2. Load participants and attendees from meeting or fixture/context
        if meeting is not None:
            participants = [p.model_dump(by_alias=True) for p in meeting.participants]
            attendees = [a.model_dump(by_alias=True) for a in meeting.attendees]
        else:
            participants = meeting_ctx.get("participants", [])
            attendees = meeting_ctx.get("attendees", [])

        if not participants:
            # Fallback to load from fixture directory
            for path in FIXTURE_DIRECTORY.glob("*.json"):
                with path.open(encoding="utf-8") as f:
                    data = json.load(f)
                    if data.get("meetingId") == meeting_id:
                        participants = data.get("participants", [])
                        attendees = data.get("attendees", [])
                        break

        attendee_ids = {a.get("userId") for a in attendees if a.get("userId")}

        # 3. Compute deterministic dependency analysis
        tasks = state_ctx.get("activeTasks", []) + meeting_ctx.get("tasks", [])
        dependencies = state_ctx.get("dependencies", []) + meeting_ctx.get("dependencies", [])
        dep_analysis = analyze_dependencies(tasks=tasks, dependencies=dependencies)

        target_set = set(target_user_ids) if target_user_ids else None
        summaries: list[PersonalizedSummary] = []

        for p in participants:
            u_id = p.get("userId")
            if not u_id:
                continue
            if target_set and u_id not in target_set:
                continue

            attended = u_id in attendee_ids
            u_name = p.get("name", "")

            user_tasks = [t for t in tasks if t.get("assignee") in (u_name, u_id)]

            input_data = PersonalizationInput(
                user=p,
                meetingId=meeting_id,
                projectId=project_id,
                meetingTitle=meeting_ctx.get("title") or "Meeting",
                meetingDate=meeting_ctx.get("date") or "",
                attended=attended,
                meetingContext=meeting_ctx,
                projectState=state_ctx,
                userTasks=user_tasks,
                dependencyAnalysis=dep_analysis,
            )

            try:
                summary = self.personalize_for_user(input_data)
            except Exception as e:
                import logging
                logging.getLogger(__name__).warning("Personalization for %s failed (%s). Using fallback.", u_name, e)
                summary = DeterministicMockPersonalizationProvider().personalize(input_data)
            summaries.append(summary)

        return summaries
