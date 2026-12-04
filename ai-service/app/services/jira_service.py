"""Jira integration service, Atlassian REST API client, and mock client."""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.request
from typing import Any, Protocol

import app.config  # Ensures ai-service/.env is loaded


class JiraClient(Protocol):
    """Protocol for Jira operations."""

    dry_run: bool

    def search_issues(self, query: str, project_key: str | None = None) -> list[dict[str, Any]]:
        """Search Jira issues matching query and optional project key."""

    def get_issue(self, issue_key: str) -> dict[str, Any] | None:
        """Fetch issue details by key."""

    def create_issue(
        self,
        project_key: str,
        summary: str,
        description: str = "",
        assignee: str | None = None,
        due_date: str | None = None,
        issue_type: str = "Task",
    ) -> dict[str, Any]:
        """Create a new Jira issue."""

    def update_issue(
        self,
        issue_key: str,
        summary: str | None = None,
        description: str | None = None,
        due_date: str | None = None,
        status: str | None = None,
    ) -> dict[str, Any]:
        """Update an existing Jira issue."""

    def assign_issue(self, issue_key: str, assignee: str) -> dict[str, Any]:
        """Assign issue to user."""


class AtlassianJiraClient:
    """Production Jira client calling Atlassian Cloud REST API v3."""

    def __init__(
        self,
        base_url: str | None = None,
        email: str | None = None,
        api_token: str | None = None,
        default_project_key: str | None = None,
        dry_run: bool | None = None,
    ) -> None:
        self.base_url = (base_url or os.getenv("JIRA_BASE_URL", "")).rstrip("/")
        self.email = email or os.getenv("JIRA_EMAIL", "")
        self.api_token = api_token or os.getenv("JIRA_API_TOKEN", "")
        self.default_project_key = default_project_key or os.getenv("JIRA_PROJECT_KEY", "SCRUM")

        if dry_run is not None:
            self.dry_run = dry_run
        else:
            self.dry_run = os.getenv("JIRA_DRY_RUN", "true").lower() in ("true", "1", "yes")

        auth_str = f"{self.email}:{self.api_token}"
        self._auth_header = f"Basic {base64.b64encode(auth_str.encode()).decode()}"

    def _request(
        self,
        endpoint: str,
        method: str = "GET",
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        url = f"{self.base_url}{endpoint}"
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {
            "Authorization": self._auth_header,
            "Accept": "application/json",
            "Content-Type": "application/json",
        }
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=10) as response:
            content = response.read().decode("utf-8")
            return json.loads(content) if content else {}

    def search_issues(self, query: str, project_key: str | None = None) -> list[dict[str, Any]]:
        target_project = project_key or self.default_project_key
        jql_clauses = [f"project = {target_project}"]
        if query and query.strip():
            clean_query = query.replace('"', '\\"')
            jql_clauses.append(f'text ~ "{clean_query}"')

        jql = " AND ".join(jql_clauses) + " ORDER BY created DESC"
        payload = {
            "jql": jql,
            "fields": ["summary", "status", "assignee", "duedate", "issuetype", "description"],
        }
        try:
            res = self._request("/rest/api/3/search/jql", method="POST", payload=payload)
            issues = []
            for item in res.get("issues", []):
                fields = item.get("fields", {})
                issues.append(
                    {
                        "key": item.get("key"),
                        "summary": fields.get("summary", ""),
                        "status": fields.get("status", {}).get("name", "To Do"),
                        "assignee": fields.get("assignee", {}).get("displayName")
                        if fields.get("assignee")
                        else None,
                        "due_date": fields.get("duedate"),
                        "issue_type": fields.get("issuetype", {}).get("name", "Task"),
                    }
                )
            return issues
        except Exception as error:
            return []

    def get_issue(self, issue_key: str) -> dict[str, Any] | None:
        try:
            res = self._request(f"/rest/api/3/issue/{issue_key}")
            fields = res.get("fields", {})
            return {
                "key": res.get("key"),
                "summary": fields.get("summary", ""),
                "status": fields.get("status", {}).get("name", "To Do"),
                "assignee": fields.get("assignee", {}).get("displayName") if fields.get("assignee") else None,
                "due_date": fields.get("duedate"),
                "issue_type": fields.get("issuetype", {}).get("name", "Task"),
            }
        except Exception:
            return None

    def create_issue(
        self,
        project_key: str,
        summary: str,
        description: str = "",
        assignee: str | None = None,
        due_date: str | None = None,
        issue_type: str = "Task",
    ) -> dict[str, Any]:
        target_project = project_key or self.default_project_key
        if self.dry_run:
            simulated_key = f"{target_project}-DRY-SIM"
            return {
                "key": simulated_key,
                "summary": summary,
                "status": "To Do",
                "assignee": assignee,
                "due_date": due_date,
                "issue_type": issue_type,
                "dry_run": True,
            }

        fields: dict[str, Any] = {
            "project": {"key": target_project},
            "summary": summary,
            "description": {
                "type": "doc",
                "version": 1,
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": description or summary}],
                    }
                ],
            },
            "issuetype": {"name": issue_type},
        }
        if due_date:
            fields["duedate"] = _format_jira_due_date(due_date)

        try:
            res = self._request("/rest/api/3/issue", method="POST", payload={"fields": fields})
            issue_key = res.get("key")
            if assignee and issue_key:
                self.assign_issue(issue_key, assignee)

            return {
                "key": issue_key,
                "summary": summary,
                "status": "To Do",
                "assignee": assignee,
                "due_date": due_date,
                "issue_type": issue_type,
                "dry_run": False,
            }
        except Exception as error:
            error_details = str(error)
            if hasattr(error, "read"):
                try:
                    error_details = error.read().decode("utf-8")
                except Exception:
                    pass
            return {
                "key": f"{target_project}-ERROR",
                "summary": summary,
                "status": "Error",
                "error": error_details,
                "assignee": assignee,
                "due_date": due_date,
                "issue_type": issue_type,
                "dry_run": False,
            }

    def update_issue(
        self,
        issue_key: str,
        summary: str | None = None,
        description: str | None = None,
        due_date: str | None = None,
        status: str | None = None,
    ) -> dict[str, Any]:
        if self.dry_run:
            return {
                "key": issue_key,
                "summary": summary,
                "due_date": due_date,
                "status": status,
                "dry_run": True,
            }

        fields: dict[str, Any] = {}
        if summary:
            fields["summary"] = summary
        if description:
            fields["description"] = {
                "type": "doc",
                "version": 1,
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": description}],
                    }
                ],
            }
        if due_date:
            fields["duedate"] = _format_jira_due_date(due_date)

        if fields:
            self._request(f"/rest/api/3/issue/{issue_key}", method="PUT", payload={"fields": fields})

        return {
            "key": issue_key,
            "summary": summary,
            "due_date": due_date,
            "status": status,
            "dry_run": False,
        }

    def assign_issue(self, issue_key: str, assignee: str) -> dict[str, Any]:
        if self.dry_run:
            return {"key": issue_key, "assignee": assignee, "dry_run": True}

        # Resolve accountId if needed or pass directly
        try:
            users = self._request(f"/rest/api/3/user/search?query={urllib.parse.quote(assignee)}")
            if users and isinstance(users, list):
                account_id = users[0].get("accountId")
                if account_id:
                    self._request(
                        f"/rest/api/3/issue/{issue_key}/assignee",
                        method="PUT",
                        payload={"accountId": account_id},
                    )
                    return {"key": issue_key, "assignee": assignee, "accountId": account_id, "dry_run": False}
        except Exception:
            pass

        return {"key": issue_key, "assignee": assignee, "dry_run": False}


class MockJiraClient:
    """In-memory deterministic Jira client for offline unit testing."""

    def __init__(self, dry_run: bool = False) -> None:
        self.dry_run = dry_run
        self.issues: dict[str, dict[str, Any]] = {}
        self._counter = 1
        self.calls: list[tuple[str, Any]] = []

    def search_issues(self, query: str, project_key: str | None = None) -> list[dict[str, Any]]:
        self.calls.append(("search_issues", {"query": query, "project_key": project_key}))
        target_project = project_key or "SCRUM"
        results = []
        tokens = set(re.findall(r"[a-z0-9]+", (query or "").lower()))

        for issue in self.issues.values():
            if target_project and not issue["key"].startswith(target_project):
                continue
            if not tokens:
                results.append(dict(issue))
            else:
                issue_tokens = set(re.findall(r"[a-z0-9]+", issue["summary"].lower()))
                if tokens & issue_tokens:
                    results.append(dict(issue))

        return results

    def get_issue(self, issue_key: str) -> dict[str, Any] | None:
        self.calls.append(("get_issue", {"issue_key": issue_key}))
        issue = self.issues.get(issue_key)
        return dict(issue) if issue else None

    def create_issue(
        self,
        project_key: str,
        summary: str,
        description: str = "",
        assignee: str | None = None,
        due_date: str | None = None,
        issue_type: str = "Task",
    ) -> dict[str, Any]:
        self.calls.append(
            (
                "create_issue",
                {
                    "project_key": project_key,
                    "summary": summary,
                    "assignee": assignee,
                    "due_date": due_date,
                },
            )
        )
        key = f"{project_key or 'SCRUM'}-{self._counter}"
        self._counter += 1

        record = {
            "key": key,
            "summary": summary,
            "description": description,
            "status": "To Do",
            "assignee": assignee,
            "due_date": due_date,
            "issue_type": issue_type,
            "dry_run": self.dry_run,
        }
        if not self.dry_run:
            self.issues[key] = record
        return record

    def update_issue(
        self,
        issue_key: str,
        summary: str | None = None,
        description: str | None = None,
        due_date: str | None = None,
        status: str | None = None,
    ) -> dict[str, Any]:
        self.calls.append(
            (
                "update_issue",
                {
                    "issue_key": issue_key,
                    "summary": summary,
                    "due_date": due_date,
                    "status": status,
                },
            )
        )
        existing = self.issues.get(issue_key, {"key": issue_key, "summary": summary or ""})
        if not self.dry_run:
            if summary:
                existing["summary"] = summary
            if description:
                existing["description"] = description
            if due_date:
                existing["due_date"] = due_date
            if status:
                existing["status"] = status
            self.issues[issue_key] = existing

        return {
            "key": issue_key,
            "summary": summary or existing.get("summary"),
            "due_date": due_date or existing.get("due_date"),
            "status": status or existing.get("status"),
            "dry_run": self.dry_run,
        }

    def assign_issue(self, issue_key: str, assignee: str) -> dict[str, Any]:
        self.calls.append(("assign_issue", {"issue_key": issue_key, "assignee": assignee}))
        if not self.dry_run and issue_key in self.issues:
            self.issues[issue_key]["assignee"] = assignee
        return {"key": issue_key, "assignee": assignee, "dry_run": self.dry_run}


class JiraService:
    """High-level service managing Jira task synchronization and duplicate prevention."""

    def __init__(self, client: JiraClient | None = None) -> None:
        self.client = client or AtlassianJiraClient()

    def find_existing_issue(self, project_key: str, title: str) -> dict[str, Any] | None:
        """Check for existing issues matching the title to prevent duplicates."""
        if not title:
            return None

        # Search Jira with project filter and title keywords
        results = self.client.search_issues(query=title, project_key=project_key)
        if not results:
            return None

        title_tokens = set(_tokenize(title))
        for issue in results:
            issue_tokens = set(_tokenize(issue.get("summary", "")))
            if not issue_tokens or not title_tokens:
                continue

            # Check overlap score (intersection over smaller token set)
            intersection = title_tokens & issue_tokens
            overlap = len(intersection) / min(len(title_tokens), len(issue_tokens))
            if overlap >= 0.6:  # 60% keyword match
                return issue

        return None

    def sync_task(
        self,
        project_key: str,
        task: dict[str, Any],
    ) -> tuple[str, dict[str, Any]]:
        """Synchronize a single task with Jira, returning (action, issue_data)."""
        title = task.get("title", "").strip()
        existing_key = task.get("jiraIssueKey")
        assignee = task.get("assignee")
        deadline = task.get("deadline")
        status = task.get("status")

        # 1. If task already has a Jira key, check and update it
        if existing_key:
            existing = self.client.get_issue(existing_key)
            if existing:
                needs_update = False
                update_kwargs: dict[str, Any] = {"issue_key": existing_key}

                if deadline and existing.get("due_date") != deadline:
                    update_kwargs["due_date"] = deadline
                    needs_update = True

                if status and existing.get("status") != status:
                    update_kwargs["status"] = status
                    needs_update = True

                if needs_update:
                    updated = self.client.update_issue(**update_kwargs)
                    return ("updated", updated)
                return ("unchanged", existing)

        # 2. Duplicate Prevention: Search for matching existing issue by title
        matched_issue = self.find_existing_issue(project_key, title)
        if matched_issue:
            issue_key = matched_issue["key"]
            needs_update = False
            update_kwargs = {"issue_key": issue_key}

            if deadline and matched_issue.get("due_date") != deadline:
                update_kwargs["due_date"] = deadline
                needs_update = True

            if needs_update:
                updated = self.client.update_issue(**update_kwargs)
                return ("updated", updated)

            return ("unchanged", matched_issue)

        # 3. Create new issue if none exists
        created = self.client.create_issue(
            project_key=project_key,
            summary=title,
            description=task.get("description", title),
            assignee=assignee,
            due_date=deadline,
        )
        return ("created", created)


def _tokenize(text: str) -> list[str]:
    stopwords = {"and", "the", "in", "of", "to", "for", "with", "a", "an", "is"}
    return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in stopwords]


def _format_jira_due_date(value: str) -> str | None:
    # Match YYYY-MM-DD
    match = re.search(r"\b(\d{4}-\d{2}-\d{2})\b", value)
    if match:
        return match.group(1)
    return None
