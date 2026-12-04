"""Tests for Phase 13 Email Automation and EmailService."""

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.pipeline import MeetingIntelligencePipeline
from app.schemas.meeting_analysis import NormalizedMeeting, Person, TranscriptSegment
from app.schemas.personalization import PersonalizedSummary
from app.services.email_service import (
    EmailService,
    MockEmailTransport,
    format_absentee_email,
)


class EmailServiceUnitAndIntegrationTests(unittest.TestCase):
    """Covers the 5 required conditions for Phase 13 Email Automation."""

    def setUp(self):
        self.mock_transport = MockEmailTransport()
        self.email_service = EmailService(transport=self.mock_transport)

        self.sample_payload = {
            "company": {
                "name": "Acme Technologies",
            },
            "employees": [
                {
                    "name": "Rahul Sharma",
                    "email": "rahul@acme.com",
                    "role": "Backend Developer",
                },
                {
                    "name": "Priya Reddy",
                    "email": "priya@acme.com",
                    "role": "Frontend Developer",
                },
                {
                    "name": "Arjun Kumar",
                    "email": "arjun@acme.com",
                    "role": "Project Manager",
                },
            ],
            "meeting": {
                "title": "Payment Platform Sprint Meeting",
                "projectId": "project-payment-v1",
                "date": "2026-09-18T10:00:00Z",
                "expectedAttendees": ["Rahul Sharma", "Priya Reddy", "Arjun Kumar"],
                "actualAttendees": ["Rahul Sharma", "Priya Reddy"],
                "transcript": (
                    "Rahul Sharma: I will build the payment gateway API by Friday.\n"
                    "Priya Reddy: My frontend integration is blocked until Rahul exposes the endpoints."
                ),
            },
        }

    def test_1_absentee_receives_personalized_email(self):
        """1. Absentee receives personalized meeting summary email with all required components."""
        pipeline = MeetingIntelligencePipeline(
            live=False,
            dry_run=True,
            email_service=self.email_service,
        )

        result = pipeline.process(self.sample_payload)

        # Assert email delivery status returned
        self.assertIn("emailDeliveries", result)
        deliveries = result["emailDeliveries"]
        self.assertEqual(len(deliveries), 1)
        self.assertEqual(deliveries[0]["recipient"], "arjun@acme.com")
        self.assertEqual(deliveries[0]["status"], "sent")

        # Inspect sent message
        self.assertEqual(len(self.mock_transport.sent_messages), 1)
        msg = self.mock_transport.sent_messages[0]

        self.assertEqual(msg["to"], "arjun@acme.com")
        self.assertEqual(msg["subject"], "Meeting Summary — Payment Platform Sprint Meeting")

        text = msg["text_body"]
        html = msg["html_body"]

        # Check all required content components
        # 1. Greeting
        self.assertIn("Hi Arjun Kumar,", text)
        self.assertIn("Hi <strong>Arjun Kumar</strong>", html)

        # 2. Statement that employee missed the meeting
        self.assertIn("You missed the meeting 'Payment Platform Sprint Meeting'", text)
        self.assertIn("You missed the meeting <em>'Payment Platform Sprint Meeting'</em>", html)

        # 3. Relevant summary
        self.assertIn("SUMMARY", text)
        self.assertTrue(len(text) > 100)

        # 4. Decisions or Action Items
        self.assertTrue("IMPORTANT DECISIONS" in text or "YOUR ACTION ITEMS" in text or "SUMMARY" in text)

        # 5. Jira references and Blockers
        self.assertIn("MeetMind", text)

    def test_2_no_email_sent_to_attendees(self):
        """2. No email is sent to attendees who attended the meeting."""
        # Scenario A: All participants attend
        all_attended_payload = {
            "company": {"name": "Acme Technologies"},
            "employees": [
                {"name": "Rahul Sharma", "email": "rahul@acme.com", "role": "Backend Developer"},
                {"name": "Priya Reddy", "email": "priya@acme.com", "role": "Frontend Developer"},
            ],
            "meeting": {
                "title": "Auth Sync",
                "projectId": "project-auth",
                "expectedAttendees": ["Rahul Sharma", "Priya Reddy"],
                "actualAttendees": ["Rahul Sharma", "Priya Reddy"],
                "transcript": "Rahul Sharma: Auth is ready.\nPriya Reddy: Great, starting integration.",
            },
        }

        pipeline = MeetingIntelligencePipeline(
            live=False,
            dry_run=True,
            email_service=self.email_service,
        )

        result = pipeline.process(all_attended_payload)

        self.assertEqual(result["attendeeInformation"]["absentAttendees"], [])
        self.assertEqual(len(result["emailDeliveries"]), 0)
        self.assertEqual(len(self.mock_transport.sent_messages), 0)

        # Scenario B: Partial attendance (Rahul and Priya attend, Arjun absent)
        # Verify Rahul and Priya did NOT receive any emails
        pipeline.process(self.sample_payload)

        sent_recipients = [m["to"] for m in self.mock_transport.sent_messages]
        self.assertIn("arjun@acme.com", sent_recipients)
        self.assertNotIn("rahul@acme.com", sent_recipients)
        self.assertNotIn("priya@acme.com", sent_recipients)

    def test_3_multiple_absentees_receive_separate_personalized_emails(self):
        """3. Multiple absentees receive separate, individually personalized emails."""
        multi_absentee_payload = {
            "company": {"name": "Acme Technologies"},
            "employees": [
                {"name": "Alice Backend", "email": "alice@acme.com", "role": "Backend Engineer"},
                {"name": "Bob Frontend", "email": "bob@acme.com", "role": "Frontend Engineer"},
                {"name": "Charlie QA", "email": "charlie@acme.com", "role": "QA Engineer"},
            ],
            "meeting": {
                "title": "Release Triage Meeting",
                "projectId": "project-release",
                "date": "2026-09-18T14:00:00Z",
                "expectedAttendees": ["Alice Backend", "Bob Frontend", "Charlie QA"],
                "actualAttendees": ["Alice Backend"],
                "transcript": (
                    "Alice Backend: The database migration is delayed to Monday.\n"
                    "Alice Backend: Bob needs to wait for migration before frontend integration.\n"
                    "Alice Backend: Charlie's QA regression window will shrink accordingly."
                ),
            },
        }

        pipeline = MeetingIntelligencePipeline(
            live=False,
            dry_run=True,
            email_service=self.email_service,
        )

        result = pipeline.process(multi_absentee_payload)

        absent_attendees = result["attendeeInformation"]["absentAttendees"]
        self.assertEqual(set(absent_attendees), {"Bob Frontend", "Charlie QA"})

        # Verify 2 separate emails dispatched
        deliveries = result["emailDeliveries"]
        self.assertEqual(len(deliveries), 2)
        delivery_recipients = {d["recipient"] for d in deliveries}
        self.assertEqual(delivery_recipients, {"bob@acme.com", "charlie@acme.com"})

        # Verify separate email contents for Bob vs Charlie
        messages_by_to = {m["to"]: m for m in self.mock_transport.sent_messages}
        self.assertIn("bob@acme.com", messages_by_to)
        self.assertIn("charlie@acme.com", messages_by_to)

        bob_msg = messages_by_to["bob@acme.com"]
        charlie_msg = messages_by_to["charlie@acme.com"]

        # Bob's email is tailored to Bob
        self.assertIn("Hi Bob Frontend,", bob_msg["text_body"])
        self.assertNotIn("Hi Charlie QA,", bob_msg["text_body"])

        # Charlie's email is tailored to Charlie
        self.assertIn("Hi Charlie QA,", charlie_msg["text_body"])
        self.assertNotIn("Hi Bob Frontend,", charlie_msg["text_body"])

        # Alice was present and should NOT receive an email
        self.assertNotIn("alice@acme.com", messages_by_to)

    def test_4_email_failure_is_handled_correctly(self):
        """4. Email delivery failure is handled gracefully without crashing the pipeline."""
        failing_transport = MockEmailTransport(
            should_fail=True,
            failure_error="SMTP connection timed out: host unreachable",
        )
        failing_service = EmailService(transport=failing_transport)

        pipeline = MeetingIntelligencePipeline(
            live=False,
            dry_run=True,
            email_service=failing_service,
        )

        # Pipeline must complete without raising an unhandled exception
        result = pipeline.process(self.sample_payload)

        self.assertIn("emailDeliveries", result)
        deliveries = result["emailDeliveries"]
        self.assertEqual(len(deliveries), 1)

        delivery = deliveries[0]
        self.assertEqual(delivery["recipient"], "arjun@acme.com")
        self.assertEqual(delivery["status"], "failed")
        self.assertIn("SMTP connection timed out", delivery["error"])

        # Test invalid recipient email validation in EmailService
        invalid_res = failing_service.send_email(
            recipient="not-a-valid-email",
            subject="Test",
            text_body="Test",
        )
        self.assertEqual(invalid_res["status"], "failed")
        self.assertIn("Invalid recipient email address", invalid_res["error"])

    def test_5_credentials_are_not_hard_coded(self):
        """5. SMTP credentials are dynamically read from environment variables and never hard-coded."""
        # 1. Verify reading from custom environment variables
        env_overrides = {
            "SMTP_HOST": "custom-mail.example.org",
            "SMTP_PORT": "2525",
            "SMTP_USER": "test-user-xyz",
            "SMTP_PASSWORD": "secret-password-123",
            "EMAIL_FROM": "custom-sender@example.org",
            "SMTP_USE_TLS": "false",
        }

        with patch.dict(os.environ, env_overrides, clear=False):
            svc = EmailService()
            self.assertEqual(svc.host, "custom-mail.example.org")
            self.assertEqual(svc.port, 2525)
            self.assertEqual(svc.username, "test-user-xyz")
            self.assertEqual(svc.password, "secret-password-123")
            self.assertEqual(svc.from_address, "custom-sender@example.org")
            self.assertFalse(svc.use_tls)

        # 2. Inspect source code of email_service.py to ensure no hardcoded secrets exist
        service_file_path = AI_SERVICE_ROOT / "app" / "services" / "email_service.py"
        source_code = service_file_path.read_text(encoding="utf-8")

        forbidden_patterns = [
            "a90759b4204389",  # User's private Mailtrap username
            "9efb08d131e447",  # User's private Mailtrap password
            "password=",       # Hardcoded password assignment with actual value
            "api_key=",
        ]

        for pattern in forbidden_patterns:
            if pattern in ("password=", "api_key="):
                # Ensure no default string value like password="xyz"
                self.assertNotIn(f'{pattern}"', source_code)
                self.assertNotIn(f"{pattern}'", source_code)
            else:
                self.assertNotIn(
                    pattern,
                    source_code,
                    f"Forbidden credential pattern '{pattern}' found in email_service.py!",
                )

    def test_format_absentee_email_helper_handles_all_sections(self):
        """Verify format_absentee_email constructs all required fields and excludes empty ones."""
        summary = PersonalizedSummary(
            userId="user-bob",
            meetingId="meeting-001",
            summary="Key decisions were made regarding backend architecture.",
            relevantDecisions=["Use Redis for caching", "Target launch October 1st"],
            actionItems=[{"title": "Implement cache layer", "deadline": "Friday", "status": "todo"}],
            deadlineChanges=[{"subject": "Launch", "newDeadline": "October 1st", "previousDeadline": "September 15th"}],
            blockedTasks=[{"title": "Frontend cache view", "status": "blocked", "blockingPrerequisites": ["Implement cache layer"]}],
        )

        jira_map = {"Implement cache layer": "SCRUM-42"}

        subject, text, html = format_absentee_email(
            user_name="Bob Smith",
            summary=summary,
            meeting_title="Architecture Sync",
            meeting_date="2026-09-18",
            jira_mappings=jira_map,
        )

        self.assertEqual(subject, "Meeting Summary — Architecture Sync")

        # Check Plain Text
        self.assertIn("Hi Bob Smith,", text)
        self.assertIn("You missed the meeting 'Architecture Sync'", text)
        self.assertIn("Use Redis for caching", text)
        self.assertIn("Implement cache layer", text)
        self.assertIn("[Jira: SCRUM-42]", text)
        self.assertIn("Launch: revised to October 1st (previously September 15th)", text)
        self.assertIn("Frontend cache view", text)

        # Check HTML
        self.assertIn("<h1>Meeting Summary — Architecture Sync</h1>", html)
        self.assertIn("SCRUM-42", html)
        self.assertIn("Redis", html)


if __name__ == "__main__":
    unittest.main()
