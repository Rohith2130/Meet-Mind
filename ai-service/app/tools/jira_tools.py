"""Strands Agents SDK controlled tools for Jira issue management."""

from __future__ import annotations

import json
from typing import Any

from strands import tool

from app.services.jira_service import JiraService


_service = JiraService()


def set_default_jira_service(service: JiraService) -> None:
    """Inject a JiraService instance (e.g. mock service during testing)."""
    global _service
    _service = service


def get_default_jira_service() -> JiraService:
    """Return the currently active JiraService instance."""
    return _service


@tool
def search_jira_issues(query: str, project_key: str | None = None) -> str:
    """Search for existing Jira issues by keyword or JQL in the specified project.

    Args:
        query: Search keywords or phrases (e.g., 'authentication API').
        project_key: Target Jira project key (e.g. 'SCRUM').

    Returns:
        JSON string representing the list of matching issues.
    """
    issues = _service.client.search_issues(query=query, project_key=project_key)
    return json.dumps(issues, indent=2)


@tool
def get_jira_issue(issue_key: str) -> str:
    """Fetch details of a specific Jira issue by its key.

    Args:
        issue_key: The issue key (e.g. 'SCRUM-10').

    Returns:
        JSON string with issue details, or error message if not found.
    """
    issue = _service.client.get_issue(issue_key)
    if not issue:
        return json.dumps({"error": f"Issue '{issue_key}' not found."})
    return json.dumps(issue, indent=2)


@tool
def create_jira_issue(
    summary: str,
    project_key: str | None = None,
    description: str = "",
    assignee: str | None = None,
    due_date: str | None = None,
    issue_type: str = "Task",
) -> str:
    """Create a new Jira issue with duplicate prevention.

    Args:
        summary: Title / summary of the task.
        project_key: Project key (e.g. 'SCRUM').
        description: Description of the task.
        assignee: User name or email to assign.
        due_date: Due date formatted as YYYY-MM-DD or readable string.
        issue_type: Issue type, default 'Task'.

    Returns:
        JSON string representing the created or matched issue.
    """
    target_project = project_key or getattr(_service.client, "default_project_key", "SCRUM")
    action, issue = _service.sync_task(
        project_key=target_project,
        task={
            "title": summary,
            "description": description,
            "assignee": assignee,
            "deadline": due_date,
        },
    )
    return json.dumps({"action": action, "issue": issue}, indent=2)


@tool
def update_jira_issue(
    issue_key: str,
    summary: str | None = None,
    description: str | None = None,
    due_date: str | None = None,
    status: str | None = None,
) -> str:
    """Update fields on an existing Jira issue.

    Args:
        issue_key: The issue key (e.g. 'SCRUM-10').
        summary: Optional updated summary.
        description: Optional updated description.
        due_date: Optional updated due date.
        status: Optional updated status.

    Returns:
        JSON string representing the updated issue.
    """
    result = _service.client.update_issue(
        issue_key=issue_key,
        summary=summary,
        description=description,
        due_date=due_date,
        status=status,
    )
    return json.dumps(result, indent=2)


@tool
def assign_jira_issue(issue_key: str, assignee_name_or_email: str) -> str:
    """Assign an existing Jira issue to a user.

    Args:
        issue_key: The issue key (e.g. 'SCRUM-10').
        assignee_name_or_email: The assignee's display name or email.

    Returns:
        JSON string representing assignment result.
    """
    result = _service.client.assign_issue(
        issue_key=issue_key,
        assignee=assignee_name_or_email,
    )
    return json.dumps(result, indent=2)
