"""Jira Agent for synchronizing meeting intelligence tasks with Jira issues."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from typing import Any

from app.schemas.context_retrieval import RetrievedContext
from app.schemas.jira_sync import JiraSyncResult
from app.services.jira_service import JiraService
from app.tools.jira_tools import (
    assign_jira_issue,
    create_jira_issue,
    get_default_jira_service,
    get_jira_issue,
    search_jira_issues,
    update_jira_issue,
)


JIRA_AGENT_SYSTEM_PROMPT = """
You are the Jira Synchronization Agent for MeetMind.
Your responsibility is to synchronize tasks extracted from meeting intelligence into Jira issues.

Rules:
1. Examine the current meeting context and project state.
2. For each task, check whether an appropriate Jira issue already exists using search_jira_issues.
3. If an issue already exists, update it using update_jira_issue if deadlines, description, or status have changed.
4. If no issue exists, create a new issue using create_jira_issue.
5. If an assignee is identified, ensure the issue is assigned using assign_jira_issue.
6. Never create duplicate issues for the same task.
7. Only use the provided tools to interact with Jira.
""".strip()


class JiraAgent:
    """Agent synchronizing structured meeting context with Jira."""

    def __init__(
        self,
        service: JiraService | None = None,
        backend_url: str | None = None,
    ) -> None:
        self.service = service or get_default_jira_service()
        self.backend_url = (backend_url or os.getenv("BACKEND_URL", "http://localhost:3000")).rstrip("/")

    def sync(
        self,
        context: RetrievedContext | dict[str, Any],
        jira_project_key: str | None = None,
    ) -> JiraSyncResult:
        """Deterministically synchronize extracted tasks with Jira and update MongoDB mapping."""
        ctx_dict = context.model_dump(by_alias=True) if isinstance(context, RetrievedContext) else context

        project_id = ctx_dict.get("currentMeetingContext", {}).get("projectId") or ctx_dict.get(
            "currentProjectState", {}
        ).get("projectId", "default-project")
        meeting_id = ctx_dict.get("currentMeetingContext", {}).get("meetingId", "unknown-meeting")

        target_project_key = (
            jira_project_key
            or os.getenv("JIRA_PROJECT_KEY")
            or getattr(self.service.client, "default_project_key", "SCRUM")
        )

        # Collect tasks from current meeting context and project state
        meeting_tasks = ctx_dict.get("currentMeetingContext", {}).get("tasks", [])
        state_tasks = ctx_dict.get("currentProjectState", {}).get("activeTasks", [])

        # Build merged unique tasks by title
        tasks_by_title: dict[str, dict[str, Any]] = {}
        for t in state_tasks:
            title = t.get("title", "").strip()
            if title:
                tasks_by_title[title] = dict(t)

        for t in meeting_tasks:
            title = t.get("title", "").strip()
            if title:
                if title in tasks_by_title:
                    # Update with latest meeting information (deadline, status, description)
                    tasks_by_title[title].update({k: v for k, v in t.items() if v is not None})
                else:
                    tasks_by_title[title] = dict(t)

        created_issues: list[dict[str, Any]] = []
        updated_issues: list[dict[str, Any]] = []
        unchanged_issues: list[dict[str, Any]] = []
        task_mappings: dict[str, str] = {}

        for title, task in tasks_by_title.items():
            action, issue = self.service.sync_task(project_key=target_project_key, task=task)
            issue_key = issue.get("key")
            if issue_key:
                task_mappings[title] = issue_key

            if action == "created":
                created_issues.append(issue)
            elif action == "updated":
                updated_issues.append(issue)
            else:
                unchanged_issues.append(issue)

        # Persist MongoDB <-> Jira mappings back to backend
        self._persist_mappings(project_id, task_mappings)

        is_dry_run = getattr(self.service.client, "dry_run", False)

        return JiraSyncResult(
            projectId=project_id,
            meetingId=meeting_id,
            createdIssues=created_issues,
            updatedIssues=updated_issues,
            unchangedIssues=unchanged_issues,
            taskMappings=task_mappings,
            dryRun=is_dry_run,
        )

    def _persist_mappings(self, project_id: str, mappings: dict[str, str]) -> None:
        """Call backend REST endpoint to store jiraIssueKey on MongoDB Task documents."""
        if not mappings:
            return

        payload = {
            "projectId": project_id,
            "mappings": [{"title": title, "jiraIssueKey": key} for title, key in mappings.items()],
        }

        url = f"{self.backend_url}/api/tasks/jira-mapping"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=5) as resp:
                pass
        except Exception:
            # Non-blocking if backend is offline during local isolated unit test
            pass

    def get_strands_tools(self) -> list[Any]:
        """Return the controlled tools for Strands Agent orchestration."""
        return [
            search_jira_issues,
            get_jira_issue,
            create_jira_issue,
            update_jira_issue,
            assign_jira_issue,
        ]
