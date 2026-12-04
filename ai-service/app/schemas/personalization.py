"""Pydantic schemas for Phase 10 Personalization Agent."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class BlockedTaskInfo(BaseModel):
    """Information regarding a task blocked by incomplete dependencies."""

    model_config = ConfigDict(populate_by_name=True)

    title: str
    status: str = "blocked"
    blocking_prerequisites: list[str] = Field(default_factory=list, alias="blockingPrerequisites")


class DeadlineChangeInfo(BaseModel):
    """Details on a deadline change relevant to the user."""

    model_config = ConfigDict(populate_by_name=True)

    subject: str
    new_deadline: str = Field(alias="newDeadline")
    previous_deadline: str | None = Field(default=None, alias="previousDeadline")


class PersonalizedSummary(BaseModel):
    """Structured personalized meeting summary tailored to a specific user."""

    model_config = ConfigDict(populate_by_name=True)

    user_id: str = Field(alias="userId")
    meeting_id: str = Field(alias="meetingId")
    summary: str
    relevant_decisions: list[str] = Field(default_factory=list, alias="relevantDecisions")
    action_items: list[dict[str, Any]] = Field(default_factory=list, alias="actionItems")
    deadline_changes: list[dict[str, Any]] = Field(default_factory=list, alias="deadlineChanges")
    blocked_tasks: list[dict[str, Any]] = Field(default_factory=list, alias="blockedTasks")


class PersonalizationInput(BaseModel):
    """Input payload assembled for the Personalization Agent."""

    model_config = ConfigDict(populate_by_name=True)

    user: dict[str, Any]  # { userId, name, role }
    meeting_id: str = Field(alias="meetingId")
    project_id: str = Field(alias="projectId")
    meeting_title: str = Field(alias="meetingTitle")
    meeting_date: str = Field(alias="meetingDate")
    attended: bool
    meeting_context: dict[str, Any] = Field(default_factory=dict, alias="meetingContext")
    project_state: dict[str, Any] = Field(default_factory=dict, alias="projectState")
    user_tasks: list[dict[str, Any]] = Field(default_factory=list, alias="userTasks")
    dependency_analysis: dict[str, Any] = Field(default_factory=dict, alias="dependencyAnalysis")


class MeetingPersonalizationRequest(BaseModel):
    """Request to generate personalized summaries for meeting participants."""

    model_config = ConfigDict(populate_by_name=True)

    meeting_id: str = Field(alias="meetingId")
    project_id: str = Field(alias="projectId")
    target_user_ids: list[str] | None = Field(default=None, alias="targetUserIds")


class MeetingPersonalizationResponse(BaseModel):
    """Response containing personalized summaries for meeting participants."""

    model_config = ConfigDict(populate_by_name=True)

    meeting_id: str = Field(alias="meetingId")
    project_id: str = Field(alias="projectId")
    summaries: list[PersonalizedSummary] = Field(default_factory=list)
