"""Pydantic schemas for Jira synchronization."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class JiraIssueItem(BaseModel):
    """Normalized Jira issue data representation."""

    model_config = ConfigDict(populate_by_name=True)

    key: str
    summary: str
    status: str = "To Do"
    assignee: str | None = None
    due_date: str | None = Field(default=None, alias="dueDate")
    issue_type: str = Field(default="Task", alias="issueType")
    dry_run: bool = Field(default=False, alias="dryRun")


class JiraSyncResult(BaseModel):
    """Result of synchronizing extracted meeting tasks with Jira."""

    model_config = ConfigDict(populate_by_name=True)

    project_id: str = Field(alias="projectId")
    meeting_id: str = Field(alias="meetingId")
    created_issues: list[dict[str, Any]] = Field(default_factory=list, alias="createdIssues")
    updated_issues: list[dict[str, Any]] = Field(default_factory=list, alias="updatedIssues")
    unchanged_issues: list[dict[str, Any]] = Field(default_factory=list, alias="unchangedIssues")
    task_mappings: dict[str, str] = Field(default_factory=dict, alias="taskMappings")
    dry_run: bool = Field(default=False, alias="dryRun")


class JiraSyncRequest(BaseModel):
    """Request to synchronize a meeting's tasks to Jira."""

    model_config = ConfigDict(populate_by_name=True)

    project_id: str = Field(alias="projectId")
    meeting_id: str = Field(alias="meetingId")
    jira_project_key: str | None = Field(default=None, alias="jiraProjectKey")
    dry_run: bool | None = Field(default=None, alias="dryRun")
