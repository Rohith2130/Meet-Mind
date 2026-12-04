"""Decoupled Email Service for Phase 13 Email Automation."""

from __future__ import annotations

import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Protocol

import app.config  # Ensures ai-service/.env is loaded
from app.schemas.personalization import PersonalizedSummary


class EmailTransport(Protocol):
    """Protocol for sending an email message."""

    def send(
        self,
        from_addr: str,
        to_addr: str,
        msg: MIMEMultipart,
    ) -> None:
        """Send message via transport."""


class MockEmailTransport:
    """Mock in-memory email transport for deterministic testing without external SMTP calls."""

    def __init__(self, should_fail: bool = False, failure_error: str | None = None) -> None:
        self.sent_messages: list[dict[str, Any]] = []
        self.should_fail = should_fail
        self.failure_error = failure_error or "Simulated SMTP delivery failure"

    def send(self, from_addr: str, to_addr: str, msg: MIMEMultipart) -> None:
        if self.should_fail:
            raise RuntimeError(self.failure_error)

        subject = msg.get("Subject", "")
        text_body = ""
        html_body = ""

        if msg.is_multipart():
            for part in msg.walk():
                content_type = part.get_content_type()
                payload = part.get_payload(decode=True)
                if payload:
                    text_str = payload.decode("utf-8", errors="replace")
                    if content_type == "text/plain":
                        text_body = text_str
                    elif content_type == "text/html":
                        html_body = text_str
        else:
            payload = msg.get_payload(decode=True)
            if payload:
                text_body = payload.decode("utf-8", errors="replace")

        self.sent_messages.append(
            {
                "from": from_addr,
                "to": to_addr,
                "subject": subject,
                "text_body": text_body,
                "html_body": html_body,
                "raw_message": msg,
            }
        )


class LiveSmtpTransport:
    """Production transport sending real emails over SMTP with TLS support."""

    def __init__(
        self,
        host: str,
        port: int = 587,
        username: str | None = None,
        password: str | None = None,
        use_tls: bool = True,
        timeout: float = 15.0,
    ) -> None:
        self.host = host
        self.port = port
        self.username = username
        self.password = password
        self.use_tls = use_tls
        self.timeout = timeout

    def send(self, from_addr: str, to_addr: str, msg: MIMEMultipart) -> None:
        server = smtplib.SMTP(self.host, self.port, timeout=self.timeout)
        try:
            if self.use_tls:
                server.starttls()
            if self.username and self.password:
                clean_pw = self.password.replace(" ", "") if self.password else ""
                server.login(self.username, clean_pw)
            server.sendmail(from_addr, [to_addr], msg.as_string())
        finally:
            try:
                server.quit()
            except Exception:
                pass


class EmailService:
    """Clean, decoupled email delivery service reading configuration from environment."""

    def __init__(
        self,
        transport: EmailTransport | None = None,
        host: str | None = None,
        port: int | None = None,
        username: str | None = None,
        password: str | None = None,
        from_address: str | None = None,
        use_tls: bool | None = None,
    ) -> None:
        # Load from environment without hardcoded secrets
        self.host = host if host is not None else os.getenv("SMTP_HOST")
        self.port = port if port is not None else int(os.getenv("SMTP_PORT", "587"))
        self.username = username if username is not None else os.getenv("SMTP_USER")
        self.password = password if password is not None else os.getenv("SMTP_PASSWORD")
        self.from_address = (
            from_address
            if from_address is not None
            else os.getenv("EMAIL_FROM", "meeting-assistant@example.com")
        )
        if use_tls is not None:
            self.use_tls = use_tls
        else:
            self.use_tls = os.getenv("SMTP_USE_TLS", "true").lower() in ("true", "1", "yes")

        if transport is not None:
            self.transport = transport
        elif self.host:
            self.transport = LiveSmtpTransport(
                host=self.host,
                port=self.port,
                username=self.username,
                password=self.password,
                use_tls=self.use_tls,
            )
        else:
            self.transport = MockEmailTransport()

    def send_email(
        self,
        recipient: str,
        subject: str,
        text_body: str,
        html_body: str | None = None,
    ) -> dict[str, Any]:
        """Send an email to a single recipient and return structured delivery status."""
        recipient_clean = recipient.strip()
        if not recipient_clean or "@" not in recipient_clean:
            return {
                "recipient": recipient,
                "status": "failed",
                "error": f"Invalid recipient email address: '{recipient}'",
            }

        try:
            msg = MIMEMultipart("alternative")
            msg["Subject"] = subject
            msg["From"] = self.from_address
            msg["To"] = recipient_clean

            # Plain text part
            msg.attach(MIMEText(text_body, "plain", "utf-8"))

            # HTML part if provided
            if html_body:
                msg.attach(MIMEText(html_body, "html", "utf-8"))

            self.transport.send(self.from_address, recipient_clean, msg)
            return {"recipient": recipient_clean, "status": "sent"}
        except Exception as exc:
            return {
                "recipient": recipient_clean,
                "status": "failed",
                "error": str(exc),
            }


def format_absentee_email(
    user_name: str,
    summary: PersonalizedSummary,
    meeting_title: str,
    meeting_date: str | None = None,
    jira_mappings: dict[str, str] | None = None,
) -> tuple[str, str, str]:
    """Format tailored subject, plain text, and HTML email body for an absent employee.

    Reuses existing personalized summary output without generating independent summaries.
    Omits irrelevant empty sections.
    """
    subject = f"Meeting Summary — {meeting_title}"
    date_str = f" on {meeting_date}" if meeting_date else ""
    jira_map = jira_mappings or {}

    # -------------------------------------------------------------
    # 1. Plain Text Body Construction
    # -------------------------------------------------------------
    text_lines: list[str] = [
        f"Hi {user_name},",
        "",
        f"You missed the meeting '{meeting_title}'{date_str}. Here is your personalized briefing:",
        "",
    ]

    # Summary Narrative
    if summary.summary:
        text_lines.append("SUMMARY")
        text_lines.append("-------")
        text_lines.append(summary.summary)
        text_lines.append("")

    # Important Decisions
    if summary.relevant_decisions:
        text_lines.append("IMPORTANT DECISIONS")
        text_lines.append("-------------------")
        for decision in summary.relevant_decisions:
            text_lines.append(f"- {decision}")
        text_lines.append("")

    # Action Items
    if summary.action_items:
        text_lines.append("YOUR ACTION ITEMS")
        text_lines.append("-----------------")
        for item in summary.action_items:
            title = item.get("title", "")
            deadline = item.get("deadline")
            status = item.get("status", "assigned")
            jira_key = _find_matching_jira_key(title, jira_map)
            jira_suffix = f" [Jira: {jira_key}]" if jira_key else ""
            deadline_suffix = f" (Deadline: {deadline})" if deadline else ""
            status_suffix = f" [{status}]" if status else ""
            text_lines.append(f"- {title}{status_suffix}{deadline_suffix}{jira_suffix}")
        text_lines.append("")

    # Deadline Changes
    if summary.deadline_changes:
        text_lines.append("DEADLINE CHANGES")
        text_lines.append("----------------")
        for change in summary.deadline_changes:
            subj = change.get("subject", "Schedule change")
            new_dl = change.get("newDeadline", "")
            prev_dl = change.get("previousDeadline")
            prev_str = f" (previously {prev_dl})" if prev_dl else ""
            text_lines.append(f"- {subj}: revised to {new_dl}{prev_str}")
        text_lines.append("")

    # Project Impact / Blocked Tasks
    if summary.blocked_tasks:
        text_lines.append("PROJECT IMPACT & BLOCKERS")
        text_lines.append("-------------------------")
        for blocked in summary.blocked_tasks:
            b_title = blocked.get("title", "")
            prereqs = blocked.get("blockingPrerequisites", [])
            prereq_str = f" by: {', '.join(prereqs)}" if prereqs else ""
            jira_key = _find_matching_jira_key(b_title, jira_map)
            jira_suffix = f" [Jira: {jira_key}]" if jira_key else ""
            text_lines.append(f"- Work Blocked: '{b_title}'{jira_suffix} is blocked{prereq_str}")
        text_lines.append("")

    # Jira References (Direct highlights when relevant)
    relevant_jira_items = _extract_relevant_jira_references(summary, jira_map)
    if relevant_jira_items:
        text_lines.append("JIRA REFERENCES")
        text_lines.append("---------------")
        for key, task_name in relevant_jira_items:
            text_lines.append(f"- {key}: {task_name}")
        text_lines.append("")

    text_lines.append("Best regards,")
    text_lines.append("MeetMind Intelligence")

    text_body = "\n".join(text_lines)

    # -------------------------------------------------------------
    # 2. HTML Body Construction
    # -------------------------------------------------------------
    html_parts: list[str] = [
        "<!DOCTYPE html>",
        "<html>",
        "<head>",
        '<meta charset="utf-8">',
        "<style>",
        "  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 620px; margin: 0 auto; padding: 24px 16px; }",
        "  .header { border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }",
        "  .badge-missed { display: inline-block; background-color: #fee2e2; color: #991b1b; padding: 4px 10px; border-radius: 9999px; font-size: 13px; font-weight: 600; margin-bottom: 12px; }",
        "  h1 { font-size: 20px; margin: 0 0 6px 0; color: #0f172a; }",
        "  .subtitle { font-size: 14px; color: #64748b; margin: 0; }",
        "  .card { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 18px; }",
        "  .section-title { font-size: 14px; text-transform: uppercase; letter-spacing: 0.05em; font-weight: 700; color: #475569; margin: 0 0 10px 0; }",
        "  ul { margin: 0; padding-left: 20px; }",
        "  li { margin-bottom: 8px; font-size: 14px; }",
        "  .jira-tag { background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px; font-size: 12px; font-family: monospace; font-weight: 600; }",
        "  .footer { margin-top: 28px; border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 13px; color: #94a3b8; text-align: center; }",
        "</style>",
        "</head>",
        "<body>",
        '  <div class="header">',
        '    <span class="badge-missed">Absentee Briefing</span>',
        f"    <h1>Meeting Summary — {meeting_title}</h1>",
        f'    <p class="subtitle">Personalized recap for {user_name}{date_str}</p>',
        "  </div>",
        f"  <p>Hi <strong>{user_name}</strong>,</p>",
        f"  <p>You missed the meeting <em>'{meeting_title}'</em>{date_str}. Here is your personalized briefing so you are fully up to speed:</p>",
    ]

    # Summary Narrative
    if summary.summary:
        html_parts.extend(
            [
                '  <div class="card">',
                '    <div class="section-title">Summary</div>',
                f"    <p style=\"margin: 0; font-size: 14px;\">{summary.summary}</p>",
                "  </div>",
            ]
        )

    # Important Decisions
    if summary.relevant_decisions:
        html_parts.extend(
            [
                '  <div class="card">',
                '    <div class="section-title">Important Decisions</div>',
                "    <ul>",
            ]
        )
        for dec in summary.relevant_decisions:
            html_parts.append(f"      <li><strong>{dec}</strong></li>")
        html_parts.extend(["    </ul>", "  </div>"])

    # Action Items
    if summary.action_items:
        html_parts.extend(
            [
                '  <div class="card">',
                '    <div class="section-title">Your Action Items</div>',
                "    <ul>",
            ]
        )
        for item in summary.action_items:
            title = item.get("title", "")
            deadline = item.get("deadline")
            status = item.get("status", "assigned")
            jira_key = _find_matching_jira_key(title, jira_map)
            jira_tag = f' <span class="jira-tag">{jira_key}</span>' if jira_key else ""
            dl_tag = f" <em>(Due: {deadline})</em>" if deadline else ""
            html_parts.append(
                f"      <li><strong>{title}</strong> [{status}]{dl_tag}{jira_tag}</li>"
            )
        html_parts.extend(["    </ul>", "  </div>"])

    # Deadline Changes
    if summary.deadline_changes:
        html_parts.extend(
            [
                '  <div class="card">',
                '    <div class="section-title">Deadline Changes</div>',
                "    <ul>",
            ]
        )
        for change in summary.deadline_changes:
            subj = change.get("subject", "Schedule update")
            new_dl = change.get("newDeadline", "")
            prev_dl = change.get("previousDeadline")
            prev_str = f" <span style=\"color: #64748b;\">(was {prev_dl})</span>" if prev_dl else ""
            html_parts.append(f"      <li>{subj}: revised to <strong>{new_dl}</strong>{prev_str}</li>")
        html_parts.extend(["    </ul>", "  </div>"])

    # Project Impact / Blocked Tasks
    if summary.blocked_tasks:
        html_parts.extend(
            [
                '  <div class="card" style="border-left: 4px solid #ef4444;">',
                '    <div class="section-title" style="color: #b91c1c;">Project Impact & Blockers</div>',
                "    <ul>",
            ]
        )
        for blocked in summary.blocked_tasks:
            b_title = blocked.get("title", "")
            prereqs = blocked.get("blockingPrerequisites", [])
            prereq_str = f" by: <strong>{', '.join(prereqs)}</strong>" if prereqs else ""
            jira_key = _find_matching_jira_key(b_title, jira_map)
            jira_tag = f' <span class="jira-tag">{jira_key}</span>' if jira_key else ""
            html_parts.append(
                f"      <li>Task <em>'{b_title}'</em>{jira_tag} is currently blocked{prereq_str}</li>"
            )
        html_parts.extend(["    </ul>", "  </div>"])

    # Jira References
    if relevant_jira_items:
        html_parts.extend(
            [
                '  <div class="card">',
                '    <div class="section-title">Jira References</div>',
                "    <ul>",
            ]
        )
        for key, task_name in relevant_jira_items:
            html_parts.append(
                f'      <li><span class="jira-tag">{key}</span>: {task_name}</li>'
            )
        html_parts.extend(["    </ul>", "  </div>"])

    html_parts.extend(
        [
            '  <div class="footer">',
            "    <p>Sent automatically by MeetMind Project Execution Agent</p>",
            "  </div>",
            "</body>",
            "</html>",
        ]
    )

    html_body = "\n".join(html_parts)
    return subject, text_body, html_body


def _find_matching_jira_key(title: str, jira_map: dict[str, str]) -> str | None:
    """Match task title to a Jira issue key from jira mappings."""
    if not title or not jira_map:
        return None
    title_lower = title.lower()
    for task_name, key in jira_map.items():
        if task_name.lower() == title_lower or task_name.lower() in title_lower or title_lower in task_name.lower():
            return key
    return None


def _extract_relevant_jira_references(
    summary: PersonalizedSummary,
    jira_map: dict[str, str],
) -> list[tuple[str, str]]:
    """Extract unique relevant Jira issue pairs (key, task_name) affecting this user."""
    items: list[tuple[str, str]] = []
    seen_keys: set[str] = set()

    for item in summary.action_items:
        title = item.get("title", "")
        key = _find_matching_jira_key(title, jira_map)
        if key and key not in seen_keys:
            seen_keys.add(key)
            items.append((key, title))

    for blocked in summary.blocked_tasks:
        title = blocked.get("title", "")
        key = _find_matching_jira_key(title, jira_map)
        if key and key not in seen_keys:
            seen_keys.add(key)
            items.append((key, title))

    return items
