import json
import os
import sys
import unittest
from pathlib import Path

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(AI_SERVICE_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.agents.jira_agent import JiraAgent  # noqa: E402
from app.main import app  # noqa: E402
from app.schemas.context_retrieval import RetrievedContext  # noqa: E402
from app.schemas.jira_sync import JiraSyncResult  # noqa: E402
from app.services.jira_service import (  # noqa: E402
    AtlassianJiraClient,
    JiraService,
    MockJiraClient,
)
from app.tools.jira_tools import (  # noqa: E402
    assign_jira_issue,
    create_jira_issue,
    get_jira_issue,
    search_jira_issues,
    set_default_jira_service,
    update_jira_issue,
)


class JiraAgentTests(unittest.TestCase):
    def setUp(self):
        self.mock_client = MockJiraClient(dry_run=False)
        self.jira_service = JiraService(client=self.mock_client)
        set_default_jira_service(self.jira_service)
        self.agent = JiraAgent(service=self.jira_service)

    def test_tools_return_valid_json_strings(self):
        # 1. Create issue tool
        create_res = json.loads(
            create_jira_issue(
                summary="Build user authentication API",
                project_key="SCRUM",
                assignee="Rahul Mehta",
                due_date="2026-09-08",
            )
        )
        self.assertEqual(create_res["action"], "created")
        issue_key = create_res["issue"]["key"]
        self.assertEqual(issue_key, "SCRUM-1")

        # 2. Get issue tool
        get_res = json.loads(get_jira_issue(issue_key=issue_key))
        self.assertEqual(get_res["key"], "SCRUM-1")
        self.assertEqual(get_res["summary"], "Build user authentication API")

        # 3. Search issues tool
        search_res = json.loads(search_jira_issues(query="authentication", project_key="SCRUM"))
        self.assertEqual(len(search_res), 1)
        self.assertEqual(search_res[0]["key"], "SCRUM-1")

        # 4. Update issue tool
        update_res = json.loads(
            update_jira_issue(issue_key="SCRUM-1", due_date="2026-09-11", status="In Progress")
        )
        self.assertEqual(update_res["due_date"], "2026-09-11")
        self.assertEqual(update_res["status"], "In Progress")

        # 5. Assign issue tool
        assign_res = json.loads(assign_jira_issue(issue_key="SCRUM-1", assignee_name_or_email="Priya Nair"))
        self.assertEqual(assign_res["assignee"], "Priya Nair")

    def test_duplicate_prevention_on_repeated_issue_creation(self):
        # First creation
        res1 = json.loads(
            create_jira_issue(summary="Authentication API endpoint implementation", project_key="SCRUM")
        )
        self.assertEqual(res1["action"], "created")
        key1 = res1["issue"]["key"]

        # Duplicate creation attempt with similar summary
        res2 = json.loads(
            create_jira_issue(summary="Authentication API endpoint implementation", project_key="SCRUM")
        )
        self.assertEqual(res2["action"], "unchanged")
        self.assertEqual(res2["issue"]["key"], key1)

        # Ensure only 1 issue was created in store
        self.assertEqual(len(self.mock_client.issues), 1)

    def test_meeting_1_creates_jira_issues_and_maps_tasks(self):
        m1_context = {
            "currentProjectState": {"projectId": "project-meetmind-alpha", "activeTasks": []},
            "relevantPreviousMeetings": [],
            "currentMeetingContext": {
                "meetingId": "meeting-001",
                "projectId": "project-meetmind-alpha",
                "tasks": [
                    {
                        "title": "Authentication API, token refresh flow, and session middleware",
                        "description": "Implement authentication endpoints.",
                        "assignee": "Rahul Mehta",
                        "deadline": "2026-09-08",
                        "status": "in_progress",
                    },
                    {
                        "title": "Login and account screens",
                        "description": "Frontend login integration.",
                        "assignee": "Priya Nair",
                        "deadline": None,
                        "status": "blocked",
                    },
                ],
            },
        }

        result = self.agent.sync(context=m1_context, jira_project_key="SCRUM")

        self.assertIsInstance(result, JiraSyncResult)
        self.assertEqual(len(result.created_issues), 2)
        self.assertEqual(len(result.updated_issues), 0)
        self.assertIn("Authentication API, token refresh flow, and session middleware", result.task_mappings)
        self.assertIn("Login and account screens", result.task_mappings)

    def test_meeting_2_updates_existing_issue_without_creating_duplicate(self):
        # Seed existing issues from Meeting 1
        self.mock_client.create_issue(
            project_key="SCRUM",
            summary="Authentication API, token refresh flow, and session middleware",
            assignee="Rahul Mehta",
            due_date="2026-09-08",
        )
        self.mock_client.create_issue(
            project_key="SCRUM",
            summary="Login and account screens",
            assignee="Priya Nair",
            due_date=None,
        )

        # Meeting 2 context: Authentication is delayed to Sept 11
        m2_context = {
            "currentProjectState": {
                "projectId": "project-meetmind-alpha",
                "activeTasks": [
                    {
                        "title": "Authentication API, token refresh flow, and session middleware",
                        "assignee": "Rahul Mehta",
                        "deadline": "2026-09-08",
                        "jiraIssueKey": "SCRUM-1",
                    },
                    {
                        "title": "Login and account screens",
                        "assignee": "Priya Nair",
                        "jiraIssueKey": "SCRUM-2",
                    },
                ],
            },
            "relevantPreviousMeetings": [],
            "currentMeetingContext": {
                "meetingId": "meeting-002",
                "projectId": "project-meetmind-alpha",
                "tasks": [
                    {
                        "title": "Authentication API, token refresh flow, and session middleware",
                        "deadline": "2026-09-11",
                        "status": "incomplete",
                    }
                ],
            },
        }

        result = self.agent.sync(context=m2_context, jira_project_key="SCRUM")

        # Must update SCRUM-1 and NOT create any duplicate issues
        self.assertEqual(len(result.created_issues), 0)
        self.assertEqual(len(result.updated_issues), 1)
        self.assertEqual(result.updated_issues[0]["key"], "SCRUM-1")
        self.assertEqual(result.updated_issues[0]["due_date"], "2026-09-11")
        self.assertEqual(len(self.mock_client.issues), 2)

    def test_dry_run_mode_does_not_mutate_jira_issues(self):
        dry_client = MockJiraClient(dry_run=True)
        dry_service = JiraService(client=dry_client)
        dry_agent = JiraAgent(service=dry_service)

        context = {
            "currentProjectState": {"projectId": "proj-1", "activeTasks": []},
            "relevantPreviousMeetings": [],
            "currentMeetingContext": {
                "meetingId": "m-1",
                "tasks": [{"title": "Dry run task", "assignee": "Rahul"}],
            },
        }

        result = dry_agent.sync(context=context, jira_project_key="SCRUM")
        self.assertTrue(result.dry_run)
        self.assertEqual(len(dry_client.issues), 0)
        self.assertEqual(len(result.created_issues), 1)
        self.assertTrue(result.created_issues[0]["dry_run"])

    def test_live_jira_connection_read_only(self):
        base_url = os.getenv("JIRA_BASE_URL")
        email = os.getenv("JIRA_EMAIL")
        token = os.getenv("JIRA_API_TOKEN")

        if not (base_url and email and token):
            self.skipTest("Live Jira credentials not configured.")

        live_client = AtlassianJiraClient(
            base_url=base_url,
            email=email,
            api_token=token,
            default_project_key="SCRUM",
            dry_run=True,
        )
        issues = live_client.search_issues(query="", project_key="SCRUM")
        self.assertIsInstance(issues, list)
        self.assertGreater(len(issues), 0)

    def test_fastapi_sync_jira_endpoint(self):
        client = TestClient(app)
        response = client.post(
            "/sync-jira",
            json={
                "projectId": "project-meetmind-alpha",
                "meetingId": "meeting-001",
                "jiraProjectKey": "SCRUM",
                "dryRun": True,
            },
        )
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIn("projectId", body)
        self.assertIn("createdIssues", body)
        self.assertIn("taskMappings", body)


if __name__ == "__main__":
    unittest.main()
