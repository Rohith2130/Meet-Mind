"""End-to-end synthetic meeting intelligence pipeline."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

# Ensure ai-service root is in sys.path
AI_SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

import app.config  # Ensures ai-service/.env is loaded
from app.agents.jira_agent import JiraAgent
from app.agents.meeting_intelligence_agent import (
    DeterministicMockMeetingProvider,
    GeminiMeetingIntelligenceProvider,
    MeetingIntelligenceAgent,
)
from app.agents.personalization_agent import (
    DeterministicMockPersonalizationProvider,
    GeminiPersonalizationProvider,
    PersonalizationAgent,
)
from app.schemas.context_retrieval import RetrievedContext
from app.schemas.meeting_analysis import (
    MeetingAnalysis,
    NormalizedMeeting,
    Person,
    TranscriptSegment,
)
from app.schemas.personalization import PersonalizedSummary
from app.services.context_retrieval_service import (
    ContextRetrievalService,
    InMemoryProjectStateProvider,
)
from app.services.dependency_intelligence_service import analyze_dependencies
from app.services.email_service import (
    EmailService,
    MockEmailTransport,
    format_absentee_email,
)
from app.services.jira_service import (
    AtlassianJiraClient,
    JiraService,
    MockJiraClient,
)
from app.services.meeting_fixture_loader import (
    FIXTURE_DIRECTORY,
    load_meeting_fixture,
)
from app.services.meeting_memory_service import (
    DeterministicMockEmbeddingProvider,
    GeminiEmbeddingProvider,
    InMemoryVectorStore,
    QdrantVectorStore,
    storeMeetingMemory,
)


GENERATED_CONTEXT_DIR = Path(__file__).resolve().parents[2] / "data" / "generated-context"


def parse_raw_transcript(
    transcript: str | list[Any],
    speaker_names: list[str] | None = None,
) -> list[TranscriptSegment]:
    """Parse raw transcript string or list of dicts into structured TranscriptSegments."""
    if isinstance(transcript, list):
        segments = []
        for i, item in enumerate(transcript):
            if isinstance(item, TranscriptSegment):
                segments.append(item)
            elif isinstance(item, dict):
                speaker = item.get("speaker") or (speaker_names[i % len(speaker_names)] if speaker_names else f"Speaker {i+1}")
                timestamp = item.get("timestamp") or f"00:{i//60:02d}:{i%60:02d}"
                text = item.get("text") or ""
                segments.append(TranscriptSegment(timestamp=timestamp, speaker=speaker, text=text))
        return segments

    if not isinstance(transcript, str):
        return []

    lines = [line.strip() for line in transcript.strip().splitlines() if line.strip()]
    if not lines:
        lines = [transcript.strip()] if transcript.strip() else []

    known_speakers = [s.strip() for s in (speaker_names or []) if s.strip()]
    segments = []
    time_pattern = re.compile(r"^\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*")

    for i, line in enumerate(lines):
        total_seconds = i * 15
        mm, ss = divmod(total_seconds, 60)
        hh, mm = divmod(mm, 60)
        timestamp = f"{hh:02d}:{mm:02d}:{ss:02d}"

        time_match = time_pattern.match(line)
        if time_match:
            raw_time = time_match.group(1)
            line = line[time_match.end():].strip()
            parts = raw_time.split(":")
            if len(parts) == 2:
                timestamp = f"00:{int(parts[0]):02d}:{int(parts[1]):02d}"
            elif len(parts) == 3:
                timestamp = f"{int(parts[0]):02d}:{int(parts[1]):02d}:{int(parts[2]):02d}"

        speaker = None
        text = line

        for name in known_speakers:
            pattern = re.compile(rf"^{re.escape(name)}\s*[:\-]\s*(.*)$", re.IGNORECASE)
            m = pattern.match(line)
            if m:
                speaker = name
                text = m.group(1).strip()
                break

        if not speaker and ":" in line:
            prefix, remainder = line.split(":", 1)
            prefix_clean = prefix.strip()
            if re.match(r"^[A-Za-z\s\.\'\-]{2,40}$", prefix_clean) and not any(
                prefix_clean.lower().startswith(skip) for skip in ("note", "decision", "action", "task", "status", "deadline")
            ):
                speaker = prefix_clean
                text = remainder.strip()

        if not speaker:
            speaker = known_speakers[i % len(known_speakers)] if known_speakers else f"Speaker {i+1}"

        segments.append(TranscriptSegment(timestamp=timestamp, speaker=speaker, text=text))

    return segments


def normalize_frontend_meeting_payload(payload: dict[str, Any]) -> NormalizedMeeting:
    """Transform frontend ProcessMeetingRequest dictionary into a NormalizedMeeting."""
    meeting_data = payload.get("meeting") or {}
    employees = payload.get("employees") or []

    title = meeting_data.get("title") or "Sprint Meeting"
    project_id = meeting_data.get("projectId") or "project-meetmind-alpha"
    date_val = meeting_data.get("date") or datetime.now(timezone.utc).isoformat()

    meeting_slug = re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-")
    meeting_id = meeting_data.get("meetingId") or f"meeting-{meeting_slug}"

    expected_names = meeting_data.get("expectedAttendees") or [e.get("name") for e in employees]
    actual_names = meeting_data.get("actualAttendees") or expected_names

    emp_by_name = {e.get("name", "").strip().lower(): e for e in employees if e.get("name")}

    participants: list[Person] = []
    seen_participant_names = set()

    for name in expected_names:
        name_clean = str(name).strip()
        name_key = name_clean.lower()
        if name_key in seen_participant_names:
            continue
        seen_participant_names.add(name_key)

        emp = emp_by_name.get(name_key, {})
        user_slug = re.sub(r"[^a-z0-9]+", "-", name_clean.lower()).strip("-")
        user_id = f"user-{user_slug}"
        participants.append(
            Person(
                userId=user_id,
                name=name_clean,
                role=emp.get("role") or "Team Member",
            )
        )

    attendees: list[Person] = []
    seen_attendee_names = set()
    for name in actual_names:
        name_clean = str(name).strip()
        name_key = name_clean.lower()
        if name_key in seen_attendee_names:
            continue
        seen_attendee_names.add(name_key)

        emp = emp_by_name.get(name_key, {})
        user_slug = re.sub(r"[^a-z0-9]+", "-", name_clean.lower()).strip("-")
        user_id = f"user-{user_slug}"
        attendees.append(
            Person(
                userId=user_id,
                name=name_clean,
                role=emp.get("role") or "Team Member",
            )
        )

    speaker_names = [a.name for a in attendees] or [p.name for p in participants]
    transcript_input = meeting_data.get("transcript") or ""
    transcript_segments = parse_raw_transcript(transcript_input, speaker_names)

    return NormalizedMeeting(
        meetingId=meeting_id,
        projectId=project_id,
        title=title,
        date=date_val,
        participants=participants,
        attendees=attendees,
        speakerNames=speaker_names,
        transcript=transcript_segments,
    )


class MeetingIntelligencePipeline:
    """Executes the complete 11-stage meeting intelligence pipeline."""

    def __init__(
        self,
        live: bool = False,
        dry_run: bool = True,
        vector_store: Any | None = None,
        embedding_provider: Any | None = None,
        project_state_provider: Any | None = None,
        jira_client: Any | None = None,
        email_service: Any | None = None,
    ) -> None:
        self.live = live
        self.dry_run = dry_run

        # Configure providers (Gemini live API vs deterministic offline test providers)
        if live and os.getenv("GEMINI_API_KEY"):
            self.analysis_provider = GeminiMeetingIntelligenceProvider()
            self.personalization_provider = GeminiPersonalizationProvider()
            self.embedding_provider = embedding_provider or GeminiEmbeddingProvider()
        else:
            self.analysis_provider = DeterministicMockMeetingProvider()
            self.personalization_provider = DeterministicMockPersonalizationProvider()
            self.embedding_provider = embedding_provider or DeterministicMockEmbeddingProvider()

        # Vector store configuration (Qdrant with instant fallback to in-memory)
        if vector_store is not None:
            self.vector_store = vector_store
        elif os.getenv("QDRANT_URL"):
            try:
                import socket
                import urllib.parse

                parsed = urllib.parse.urlparse(os.getenv("QDRANT_URL"))
                host = parsed.hostname or "localhost"
                port = parsed.port or 6333
                sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                sock.settimeout(0.3)
                probe_res = sock.connect_ex((host, port))
                sock.close()
                if probe_res == 0:
                    self.vector_store = QdrantVectorStore()
                else:
                    self.vector_store = InMemoryVectorStore()
            except Exception:
                self.vector_store = InMemoryVectorStore()
        else:
            self.vector_store = InMemoryVectorStore()

        # Jira client configuration
        if jira_client is not None:
            self.jira_client = jira_client
        elif live and os.getenv("JIRA_BASE_URL"):
            self.jira_client = AtlassianJiraClient(dry_run=dry_run)
        else:
            self.jira_client = MockJiraClient(dry_run=dry_run)

        self.project_state_provider = project_state_provider or InMemoryProjectStateProvider()
        self.jira_service = JiraService(client=self.jira_client)

        self.meeting_agent = MeetingIntelligenceAgent(provider=self.analysis_provider)
        self.jira_agent = JiraAgent(service=self.jira_service)
        self.retrieval_service = ContextRetrievalService(
            project_state_provider=self.project_state_provider,
            embedding_provider=self.embedding_provider,
            vector_store=self.vector_store,
            analysis_provider=self.analysis_provider,
        )
        self.personalization_agent = PersonalizationAgent(
            provider=self.personalization_provider,
            retrieval_service=self.retrieval_service,
        )

        if email_service is not None:
            self.email_service = email_service
        elif live and os.getenv("SMTP_HOST"):
            self.email_service = EmailService()
        else:
            self.email_service = EmailService(transport=MockEmailTransport())

    def run(
        self,
        meeting_input: str | NormalizedMeeting | dict[str, Any] | None = None,
        project_id: str = "project-meetmind-alpha",
        output_dir: Path | None = None,
        company: dict[str, Any] | None = None,
        meeting_identifier: str | None = None,
    ) -> dict[str, Any]:
        """Execute all 11 stages of the pipeline and generate stage artifacts."""
        start_time = time.time()
        actual_input = meeting_input if meeting_input is not None else meeting_identifier
        if actual_input is None:
            raise ValueError("meeting_input or meeting_identifier is required.")

        m_ident = (
            actual_input
            if isinstance(actual_input, str)
            else getattr(actual_input, "meeting_id", "dynamic-meeting")
            if isinstance(actual_input, NormalizedMeeting)
            else actual_input.get("meeting", {}).get("title") or "dynamic-meeting"
        )
        trace: dict[str, Any] = {
            "pipeline": "MeetMind End-to-End Meeting Intelligence",
            "meetingIdentifier": str(m_ident),
            "projectId": project_id,
            "startedAt": datetime.now(timezone.utc).isoformat(),
            "stages": {},
        }

        # ---------------------------------------------------------
        # Stage 1: Load Meeting
        # ---------------------------------------------------------
        if isinstance(actual_input, NormalizedMeeting):
            meeting = actual_input
        elif isinstance(actual_input, dict):
            if "fixture" in actual_input or "meetingIdentifier" in actual_input:
                fixture_key = actual_input.get("fixture") or actual_input.get("meetingIdentifier")
                fixture_name = self._resolve_fixture_name(str(fixture_key))
                normalized_dict = load_meeting_fixture(fixture_name)
                meeting = NormalizedMeeting.model_validate(normalized_dict)
            elif "meeting" in actual_input or "company" in actual_input:
                m_title = (actual_input.get("meeting", {}).get("title") or "").strip()
                if m_title and (m_title.startswith("meeting-") or m_title.startswith("m")):
                    resolved = self._resolve_fixture_name(m_title)
                    if resolved != m_title or (FIXTURE_DIRECTORY / f"{resolved}.json").exists():
                        normalized_dict = load_meeting_fixture(resolved)
                        meeting = NormalizedMeeting.model_validate(normalized_dict)
                    else:
                        meeting = normalize_frontend_meeting_payload(actual_input)
                else:
                    meeting = normalize_frontend_meeting_payload(actual_input)
            else:
                meeting = NormalizedMeeting.model_validate(actual_input)
        elif isinstance(actual_input, str):
            fixture_name = self._resolve_fixture_name(actual_input)
            normalized_dict = load_meeting_fixture(fixture_name)
            meeting = NormalizedMeeting.model_validate(normalized_dict)
        else:
            raise ValueError(f"Unsupported meeting input type: {type(actual_input)}")

        meeting_id = meeting.meeting_id
        target_project_id = meeting.project_id or project_id

        target_dir = output_dir or (GENERATED_CONTEXT_DIR / meeting_id)
        target_dir.mkdir(parents=True, exist_ok=True)

        self._save_json(target_dir / "01_normalized_meeting.json", meeting.model_dump(by_alias=True))
        trace["stages"]["1_load_meeting"] = {
            "meetingId": meeting_id,
            "title": meeting.title,
            "participantCount": len(meeting.participants),
            "segmentCount": len(meeting.transcript),
        }

        # ---------------------------------------------------------
        # Stage 2: Analyze Meeting
        # ---------------------------------------------------------
        analysis = self.meeting_agent.analyze(meeting)
        self._save_json(target_dir / "02_meeting_analysis.json", analysis.model_dump(by_alias=True))
        trace["stages"]["2_analyze_meeting"] = {
            "summary": analysis.summary,
            "taskCount": len(analysis.tasks),
            "decisionCount": len(analysis.decisions),
            "deadlineCount": len(analysis.deadlines),
            "dependencyCount": len(analysis.dependencies),
            "riskCount": len(analysis.risks),
            "changeCount": len(analysis.changes),
        }

        # ---------------------------------------------------------
        # Stage 3: Validate Structured Output
        # ---------------------------------------------------------
        validation_passed = bool(
            analysis.meeting_id == meeting_id and (analysis.tasks or analysis.decisions or analysis.summary)
        )
        trace["stages"]["3_validate_output"] = {
            "valid": validation_passed,
            "schema": "MeetingAnalysis",
        }

        # ---------------------------------------------------------
        # Stage 4: Save Meeting Context & Stage 5: Update Project State
        # ---------------------------------------------------------
        current_state = self.project_state_provider.get_project_state(target_project_id)
        existing_tasks = {t.get("title"): t for t in current_state.get("activeTasks", [])}

        # Merge newly extracted tasks
        for task in analysis.tasks:
            matched_key = None
            for key in existing_tasks:
                if key.lower() == task.title.lower():
                    matched_key = key
                    break
            if not matched_key:
                for key in existing_tasks:
                    if key.lower() in task.title.lower() or task.title.lower() in key.lower():
                        matched_key = key
                        break
            if not matched_key and task.assignee:
                for key, existing_entry in existing_tasks.items():
                    same_assignee = (
                        existing_entry.get("assignee")
                        and (
                            task.assignee.lower() in existing_entry["assignee"].lower()
                            or existing_entry["assignee"].lower() in task.assignee.lower()
                        )
                    )
                    topic_overlap = any(
                        word in key.lower() and word in task.title.lower()
                        for word in ("auth", "authentication", "frontend", "login", "screen", "endpoint", "test")
                    )
                    if same_assignee and topic_overlap:
                        matched_key = key
                        break

            entry = {
                "title": matched_key or task.title,
                "description": task.description,
                "assignee": task.assignee,
                "deadline": task.deadline or (existing_tasks[matched_key].get("deadline") if matched_key else None),
                "status": task.status or "in_progress",
                "lastUpdatedFromMeeting": meeting_id,
            }
            if matched_key:
                existing_tasks[matched_key].update(entry)
            else:
                existing_tasks[task.title] = entry

        # Ensure tasks referenced in dependencies are also tracked with assignees
        for dep in analysis.dependencies:
            if dep.blocked_task and dep.blocked_task not in existing_tasks:
                existing_tasks[dep.blocked_task] = {
                    "title": dep.blocked_task,
                    "description": f"Blocked task extracted from {meeting_id}",
                    "assignee": self._infer_assignee(dep.blocked_task, meeting),
                    "status": "todo",
                    "lastUpdatedFromMeeting": meeting_id,
                }
            if dep.blocking_task and dep.blocking_task not in existing_tasks:
                existing_tasks[dep.blocking_task] = {
                    "title": dep.blocking_task,
                    "description": f"Prerequisite task extracted from {meeting_id}",
                    "assignee": self._infer_assignee(dep.blocking_task, meeting),
                    "status": "in_progress",
                    "lastUpdatedFromMeeting": meeting_id,
                }

        # Merge dependencies across meetings
        existing_deps = {
            f"{d.get('blocked_task')}|{d.get('blocking_task')}": d
            for d in current_state.get("dependencies", [])
        }
        for dep in analysis.dependencies:
            dep_dict = dep.model_dump(by_alias=True)
            existing_deps[f"{dep.blocked_task}|{dep.blocking_task}"] = dep_dict

        updated_state = {
            "projectId": target_project_id,
            "summary": analysis.summary or current_state.get("summary", ""),
            "lastUpdatedFromMeeting": meeting_id,
            "activeTasks": list(existing_tasks.values()),
            "decisions": [d.model_dump(by_alias=True) for d in analysis.decisions],
            "dependencies": list(existing_deps.values()),
        }
        self.project_state_provider.set_project_state(target_project_id, updated_state)
        self._save_json(target_dir / "03_persisted_context.json", updated_state)
        trace["stages"]["4_save_context"] = {"persistedTaskCount": len(updated_state["activeTasks"])}
        trace["stages"]["5_update_project_state"] = {"summary": updated_state["summary"]}

        # ---------------------------------------------------------
        # Stage 6: Store Semantic Memory
        # ---------------------------------------------------------
        memory_chunks = storeMeetingMemory(meeting, self.embedding_provider, self.vector_store)
        chunks_payload = [
            {"chunkId": c.chunk_id, "text": c.text, "metadata": c.metadata} for c in memory_chunks
        ]
        self._save_json(target_dir / "04_semantic_memory.json", chunks_payload)
        trace["stages"]["6_store_semantic_memory"] = {"storedChunkCount": len(memory_chunks)}

        # ---------------------------------------------------------
        # Stage 7: Retrieve Relevant Historical Context
        # ---------------------------------------------------------
        retrieved_context = self.retrieval_service.retrieve_context(
            project_id=target_project_id,
            meeting_id=meeting_id,
            current_meeting=meeting,
            current_analysis=analysis,
        )
        self._save_json(
            target_dir / "05_retrieved_context.json", retrieved_context.model_dump(by_alias=True)
        )
        trace["stages"]["7_retrieve_historical_context"] = {
            "historicalChunkCount": len(retrieved_context.relevant_previous_meetings),
            "historicalMeetingIds": list(
                {c.get("meetingId") for c in retrieved_context.relevant_previous_meetings if c.get("meetingId")}
            ),
        }

        # ---------------------------------------------------------
        # Stage 8: Run Jira Analysis in Dry-Run Mode
        # ---------------------------------------------------------
        jira_result = self.jira_agent.sync(
            context=retrieved_context,
            jira_project_key=os.getenv("JIRA_PROJECT_KEY", "SCRUM"),
        )
        self._save_json(target_dir / "06_jira_dry_run.json", jira_result.model_dump(by_alias=True))
        trace["stages"]["8_jira_dry_run"] = {
            "createdCount": len(jira_result.created_issues),
            "updatedCount": len(jira_result.updated_issues),
            "unchangedCount": len(jira_result.unchanged_issues),
            "taskMappings": jira_result.task_mappings,
            "dryRun": jira_result.dry_run,
        }

        # ---------------------------------------------------------
        # Stage 9: Calculate Dependencies
        # ---------------------------------------------------------
        all_tasks = updated_state.get("activeTasks", [])
        all_deps = updated_state.get("dependencies", [])
        dep_intelligence = analyze_dependencies(tasks=all_tasks, dependencies=all_deps)
        self._save_json(target_dir / "07_dependency_intelligence.json", dep_intelligence)
        trace["stages"]["9_calculate_dependencies"] = {
            "blockedTaskCount": len(dep_intelligence["blockedTasks"]),
            "unblockedTaskCount": len(dep_intelligence["unblockedTasks"]),
            "affectedTaskCount": len(dep_intelligence["affectedTasks"]),
            "riskCount": len(dep_intelligence["risks"]),
        }

        # ---------------------------------------------------------
        # Stage 10: Identify Affected Users
        # ---------------------------------------------------------
        affected_users = self._identify_affected_users(
            meeting=meeting,
            analysis=analysis,
            dependency_intelligence=dep_intelligence,
        )
        self._save_json(target_dir / "08_affected_users.json", affected_users)
        trace["stages"]["10_identify_affected_users"] = {
            "affectedUserCount": len(affected_users),
            "users": [u["name"] for u in affected_users],
        }

        # ---------------------------------------------------------
        # Stage 11: Generate Personalized Summaries
        # ---------------------------------------------------------
        personalized_summaries = self.personalization_agent.generate_meeting_personalizations(
            project_id=target_project_id,
            meeting_id=meeting_id,
            meeting=meeting,
        )
        summaries_payload = [s.model_dump(by_alias=True) for s in personalized_summaries]
        self._save_json(target_dir / "09_personalized_summaries.json", summaries_payload)
        trace["stages"]["11_generate_personalized_summaries"] = {
            "generatedCount": len(personalized_summaries),
            "recipients": [s.user_id for s in personalized_summaries],
        }

        # ---------------------------------------------------------
        # Stage 12: Absentee Detection & Email Delivery
        # ---------------------------------------------------------
        attendee_ids = {a.user_id for a in meeting.attendees}
        attendee_names = {a.name.strip().lower() for a in meeting.attendees if a.name}
        absentees = [
            p for p in meeting.participants
            if p.user_id not in attendee_ids and p.name.strip().lower() not in attendee_names
        ]

        # Extract employee details for recipient email mapping if provided
        employees_data = (
            actual_input.get("employees", [])
            if isinstance(actual_input, dict)
            else []
        )
        email_by_name = {
            e.get("name", "").strip().lower(): e.get("email", "").strip()
            for e in employees_data
            if e.get("name") and e.get("email")
        }

        summary_by_user_id = {s.user_id: s for s in personalized_summaries}
        summary_by_name = {
            p.name.strip().lower(): summary_by_user_id.get(p.user_id)
            for p in meeting.participants
            if p.user_id in summary_by_user_id
        }

        comp = company or (actual_input.get("company") if isinstance(actual_input, dict) else {})
        email_deliveries: list[dict[str, Any]] = []

        for absentee in absentees:
            # Re-use existing Personalization Agent output
            p_summary = summary_by_user_id.get(absentee.user_id) or summary_by_name.get(absentee.name.strip().lower())
            if not p_summary:
                continue

            # Determine recipient email
            recipient_email = email_by_name.get(absentee.name.strip().lower())
            if not recipient_email:
                user_slug = re.sub(r"[^a-z0-9]+", "", absentee.name.lower())
                comp_slug = (
                    re.sub(r"[^a-z0-9]+", "", comp.get("name", "").lower().split()[0])
                    if comp and comp.get("name")
                    else "acme"
                )
                recipient_email = f"{user_slug}@{comp_slug}.com"

            # Format absentee email
            subject, text_body, html_body = format_absentee_email(
                user_name=absentee.name,
                summary=p_summary,
                meeting_title=meeting.title,
                meeting_date=meeting.date,
                jira_mappings=jira_result.task_mappings,
            )

            # Deliver email
            delivery = self.email_service.send_email(
                recipient=recipient_email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
            email_deliveries.append(delivery)

        self._save_json(target_dir / "10_email_deliveries.json", email_deliveries)
        trace["stages"]["12_email_automation"] = {
            "absenteeCount": len(absentees),
            "sentCount": sum(1 for d in email_deliveries if d.get("status") == "sent"),
            "failedCount": sum(1 for d in email_deliveries if d.get("status") == "failed"),
            "deliveries": email_deliveries,
        }

        # Results payload
        attendee_ids = {a.user_id for a in meeting.attendees}
        comp = company or (meeting_input.get("company") if isinstance(meeting_input, dict) else {})
        trace["results"] = {
            "meetingId": meeting_id,
            "projectId": target_project_id,
            "title": meeting.title,
            "date": meeting.date,
            "company": comp,
            "meetingSummary": analysis.summary,
            "tasks": [t.model_dump(by_alias=True) for t in analysis.tasks],
            "decisions": [d.model_dump(by_alias=True) for d in analysis.decisions],
            "dependencies": [dep.model_dump(by_alias=True) for dep in analysis.dependencies],
            "risks": [r.model_dump(by_alias=True) for r in analysis.risks],
            "projectStateChanges": updated_state,
            "projectImpact": dep_intelligence,
            "changes": [c.model_dump(by_alias=True) for c in analysis.changes],
            "deadlines": [d.model_dump(by_alias=True) for d in analysis.deadlines],
            "jiraResults": jira_result.model_dump(by_alias=True),
            "attendeeInformation": {
                "expectedAttendees": [p.name for p in meeting.participants],
                "actualAttendees": [a.name for a in meeting.attendees],
                "absentAttendees": [p.name for p in meeting.participants if p.user_id not in attendee_ids],
            },
            "absentUsers": [
                {"userId": p.user_id, "name": p.name, "role": p.role}
                for p in meeting.participants
                if p.user_id not in attendee_ids
            ],
            "personalizedSummaries": summaries_payload,
            "emailDeliveries": email_deliveries,
        }

        # Finalize trace
        elapsed = round(time.time() - start_time, 3)
        trace["completedAt"] = datetime.now(timezone.utc).isoformat()
        trace["elapsedSeconds"] = elapsed
        trace["artifactsDirectory"] = str(target_dir)

        self._save_json(target_dir / "pipeline_execution_trace.json", trace)
        return trace

    def process(
        self,
        meeting_input: str | NormalizedMeeting | dict[str, Any],
        project_id: str = "project-meetmind-alpha",
        output_dir: Path | None = None,
        company: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Execute pipeline and return consolidated Phase 12 results with pipeline trace."""
        trace = self.run(
            meeting_input=meeting_input,
            project_id=project_id,
            output_dir=output_dir,
            company=company,
        )
        results = dict(trace.get("results", {}))
        results["pipelineTrace"] = trace
        return results

    def _resolve_fixture_name(self, identifier: str) -> str:
        ident = identifier.strip().lower()
        if ident in ("meeting-001", "meeting-1", "m1"):
            return "meeting-1-auth-planning"
        if ident in ("meeting-002", "meeting-2", "m2"):
            return "meeting-2-auth-delay"
        if ident in ("meeting-003", "meeting-3", "m3"):
            return "meeting-3-auth-complete"
        if ident in ("meeting-004", "meeting-4", "m4"):
            return "meeting-4-llm-agent-gateway"
        if ident in ("meeting-005", "meeting-5", "m5"):
            return "meeting-5-websocket-streaming"
        if ident in ("meeting-006", "meeting-6", "m6"):
            return "meeting-6-security-token-rotation"

        # Check by filename or stem
        for p in FIXTURE_DIRECTORY.glob("*.json"):
            if p.stem == ident or p.name == ident:
                return p.stem

        return identifier

    def _infer_assignee(self, task_title: str, meeting: NormalizedMeeting) -> str | None:
        """Infer an assignee from task wording and meeting participants."""
        title_lower = task_title.lower()
        if "frontend" in title_lower or "login" in title_lower or "screen" in title_lower:
            for p in meeting.participants:
                if "frontend" in (p.role or "").lower() or "priya" in p.name.lower():
                    return p.name
        if "auth" in title_lower or "backend" in title_lower or "endpoint" in title_lower or "token" in title_lower:
            for p in meeting.participants:
                if "backend" in (p.role or "").lower() or "rahul" in p.name.lower():
                    return p.name
        if "test" in title_lower or "qa" in title_lower:
            for p in meeting.participants:
                if "qa" in (p.role or "").lower() or "omar" in p.name.lower():
                    return p.name
        return None

    def _identify_affected_users(
        self,
        meeting: NormalizedMeeting,
        analysis: MeetingAnalysis,
        dependency_intelligence: dict[str, Any],
    ) -> list[dict[str, Any]]:
        attendee_ids = {a.user_id for a in meeting.attendees}
        affected: list[dict[str, Any]] = []

        blocked_assignees = {
            b.get("assignee") for b in dependency_intelligence.get("blockedTasks", []) if b.get("assignee")
        }
        affected_assignees = {
            a.get("assignee") for a in dependency_intelligence.get("affectedTasks", []) if a.get("assignee")
        }

        for p in meeting.participants:
            reasons: list[str] = []
            u_name = p.name
            u_id = p.user_id
            attended = u_id in attendee_ids

            if not attended:
                reasons.append("absent_from_meeting")

            if any(t.assignee == u_name for t in analysis.tasks):
                reasons.append("assigned_new_action_item")

            if u_name in blocked_assignees:
                reasons.append("work_directly_blocked")

            if u_name in affected_assignees:
                reasons.append("work_transitively_affected_by_schedule_delay")

            if "qa" in (p.role or "").lower() and (analysis.risks or analysis.changes):
                reasons.append("qa_regression_testing_window_impact")

            if reasons:
                severity = "high" if ("work_directly_blocked" in reasons or "absent_from_meeting" in reasons) else "medium"
                affected.append(
                    {
                        "userId": u_id,
                        "name": u_name,
                        "role": p.role,
                        "attended": attended,
                        "impactSeverity": severity,
                        "reasons": reasons,
                    }
                )

        return affected

    def _save_json(self, path: Path, data: Any) -> None:
        with path.open("w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)


def print_execution_trace(trace: dict[str, Any]) -> None:
    """Print a clean visual trace of the pipeline execution to stdout."""
    stages = trace.get("stages", {})
    m_id = trace.get("meetingIdentifier", "")
    p_id = trace.get("projectId", "")
    elapsed = trace.get("elapsedSeconds", 0)

    print("\n" + "=" * 70)
    print(f"MEETMIND END-TO-END MEETING INTELLIGENCE PIPELINE")
    print(f"Meeting: {m_id} | Project: {p_id} | Runtime: {elapsed}s")
    print("=" * 70)

    s1 = stages.get("1_load_meeting", {})
    print(f"[Stage  1/11] Loaded Meeting: {s1.get('meetingId')} ('{s1.get('title')}')")

    s2 = stages.get("2_analyze_meeting", {})
    print(
        f"[Stage  2/11] Analyzed Meeting: Extracted {s2.get('taskCount')} tasks, "
        f"{s2.get('decisionCount')} decisions, {s2.get('riskCount')} risks, {s2.get('changeCount')} changes"
    )

    s3 = stages.get("3_validate_output", {})
    print(f"[Stage  3/11] Validated Output: Schema validation {'PASSED' if s3.get('valid') else 'FAILED'}")

    s4 = stages.get("4_save_context", {})
    print(f"[Stage  4/11] Saved Meeting Context: Persisted {s4.get('persistedTaskCount')} tasks to project state")

    s5 = stages.get("5_update_project_state", {})
    print(f"[Stage  5/11] Updated Project State: Active state summary synchronized")

    s6 = stages.get("6_store_semantic_memory", {})
    print(f"[Stage  6/11] Stored Semantic Memory: {s6.get('storedChunkCount')} speaker chunks stored in vector memory")

    s7 = stages.get("7_retrieve_historical_context", {})
    print(
        f"[Stage  7/11] Retrieved Historical Context: Found {s7.get('historicalChunkCount')} relevant chunks "
        f"from previous meetings ({', '.join(s7.get('historicalMeetingIds', [])) or 'none'})"
    )

    s8 = stages.get("8_jira_dry_run", {})
    print(
        f"[Stage  8/11] Jira Dry-Run Sync: {s8.get('createdCount')} created, {s8.get('updatedCount')} updated, "
        f"{s8.get('unchangedCount')} unchanged (dry_run={s8.get('dryRun')})"
    )

    s9 = stages.get("9_calculate_dependencies", {})
    print(
        f"[Stage  9/11] Calculated Dependencies: {s9.get('blockedTaskCount')} blocked, "
        f"{s9.get('affectedTaskCount')} affected, {s9.get('riskCount')} schedule risks"
    )

    s10 = stages.get("10_identify_affected_users", {})
    print(f"[Stage 10/11] Identified Affected Users: {s10.get('affectedUserCount')} users ({', '.join(s10.get('users', []))})")

    s11 = stages.get("11_generate_personalized_summaries", {})
    print(f"[Stage 11/11] Generated Personalized Summaries: {s11.get('generatedCount')} summaries generated")

    s12 = stages.get("12_email_automation", {})
    print(
        f"[Stage 12/12] Email Automation: {s12.get('sentCount', 0)} sent, "
        f"{s12.get('failedCount', 0)} failed to {s12.get('absenteeCount', 0)} absentees"
    )

    print("-" * 70)
    print("EXECUTION FLOW:")
    print(
        "Meeting -> Analysis -> Context -> Memory -> Historical Context -> "
        "Jira Dry-Run -> Dependencies -> Personalization -> Absentee Emails"
    )
    print("-" * 70)
    print(f"Artifacts saved to: {trace.get('artifactsDirectory')}")
    print("=" * 70 + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Run the MeetMind End-to-End Meeting Intelligence Pipeline.")
    parser.add_argument(
        "--meeting",
        default="meeting-002",
        help="Meeting identifier (e.g. meeting-001, meeting-002, meeting-003, or fixture name). Default: meeting-002",
    )
    parser.add_argument(
        "--project",
        default="project-meetmind-alpha",
        help="Project identifier. Default: project-meetmind-alpha",
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Use live external services (Gemini, Jira) if credentials exist in .env",
    )
    parser.add_argument(
        "--no-dry-run",
        action="store_true",
        help="Disable dry-run mode for Jira mutations (defaults to dry-run true)",
    )

    args = parser.parse_args()
    pipeline = MeetingIntelligencePipeline(
        live=args.live,
        dry_run=not args.no_dry_run,
    )
    trace = pipeline.run(
        meeting_identifier=args.meeting,
        project_id=args.project,
    )
    print_execution_trace(trace)


if __name__ == "__main__":
    main()
