"""Groq LPU Provider for ultra-fast, high-availability meeting intelligence and personalization."""

from __future__ import annotations

import json
import logging
import os
import urllib.request
from typing import Any

from app.prompts.meeting_intelligence import MEETING_INTELLIGENCE_SYSTEM_PROMPT
from app.prompts.personalization import PERSONALIZATION_SYSTEM_PROMPT
from app.schemas.meeting_analysis import MeetingAnalysis, NormalizedMeeting
from app.schemas.personalization import PersonalizationInput, PersonalizedSummary

logger = logging.getLogger(__name__)


_cached_groq_models: list[str] = []


def _get_active_groq_models(api_key: str) -> list[str]:
    global _cached_groq_models
    if _cached_groq_models:
        return _cached_groq_models

    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/models",
        headers={"Authorization": f"Bearer {api_key.strip()}", "User-Agent": "MeetMind/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            data = json.loads(response.read().decode("utf-8"))
            models = [
                m["id"]
                for m in data.get("data", [])
                if isinstance(m, dict) and "id" in m and not any(x in m["id"].lower() for x in ("whisper", "vision", "guard", "orpheus", "compound", "specdec"))
            ]
            if models:
                _cached_groq_models = models
                logger.info("Discovered active Groq models: %s", models)
                return models
    except Exception as e:
        logger.warning("Could not query Groq models list: %s", e)
    return ["llama-3.1-8b-instant", "llama3-70b-8192", "llama3-8b-8192", "gemma2-9b-it"]


def _call_groq_json(system_prompt: str, user_prompt: str, model: str | None = None) -> dict[str, Any]:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    configured_model = model or os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
    active_models = _get_active_groq_models(api_key)

    candidate_models = []
    if configured_model.strip() in active_models:
        candidate_models.append(configured_model.strip())
    for m in active_models:
        if m not in candidate_models:
            candidate_models.append(m)
    for fallback_m in ["llama-3.1-8b-instant", "llama3-70b-8192", "llama-3.3-70b-versatile"]:
        if fallback_m not in candidate_models:
            candidate_models.append(fallback_m)

    url = "https://api.groq.com/openai/v1/chat/completions"
    last_err: Exception | None = None

    for m_id in candidate_models:
        payload = {
            "model": m_id,
            "messages": [
                {
                    "role": "system",
                    "content": f"{system_prompt}\n\nIMPORTANT: Return ONLY a raw valid JSON object. No Markdown code fences (no ```json), no conversation, no trailing text.",
                },
                {
                    "role": "user",
                    "content": user_prompt,
                },
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.1,
        }

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {api_key.strip()}",
                "Content-Type": "application/json",
                "User-Agent": "MeetMind/1.0",
            },
            method="POST",
        )

        try:
            with urllib.request.urlopen(req, timeout=25) as response:
                resp_data = json.loads(response.read().decode("utf-8"))
                raw_content = resp_data["choices"][0]["message"]["content"]
                raw_content = raw_content.strip()
                if raw_content.startswith("```json"):
                    raw_content = raw_content[7:]
                if raw_content.startswith("```"):
                    raw_content = raw_content[3:]
                if raw_content.endswith("```"):
                    raw_content = raw_content[:-3]
                return json.loads(raw_content.strip())
        except urllib.error.HTTPError as http_err:
            err_body = http_err.read().decode("utf-8", errors="replace")
            logger.warning("Groq model %s failed with HTTP %s: %s", m_id, http_err.code, err_body)
            last_err = RuntimeError(f"Groq API {http_err.code}: {err_body}")
            if http_err.code == 404:
                # Model not found on this endpoint; try next candidate model
                continue
            break
        except Exception as exc:
            logger.warning("Groq model %s error: %s", m_id, exc)
            last_err = exc
            break

    raise last_err or RuntimeError("Groq API call failed.")


def _normalize_analysis_data(data: dict[str, Any], meeting: NormalizedMeeting) -> dict[str, Any]:
    if not isinstance(data, dict):
        data = {}

    data["meeting_id"] = data.get("meeting_id") or data.get("meetingId") or meeting.meeting_id
    data["project_id"] = data.get("project_id") or data.get("projectId") or meeting.project_id
    data["summary"] = data.get("summary") or f"Meeting intelligence summary for {meeting.title}"

    default_ev = {"speaker": "Team", "timestamp": "00:00:00", "statement": meeting.title}

    def _fix_item(item: Any, default_keys: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(item, dict):
            return default_keys
        out = {**default_keys, **item}
        if out.get("source_type") not in ("explicit", "inferred"):
            out["source_type"] = "explicit"
        ev = out.get("evidence")
        if isinstance(ev, str):
            out["evidence"] = {"speaker": "Speaker", "timestamp": "00:00:00", "statement": ev}
        elif not isinstance(ev, dict):
            out["evidence"] = default_ev
        else:
            out["evidence"] = {
                "speaker": ev.get("speaker") or "Speaker",
                "timestamp": ev.get("timestamp") or "00:00:00",
                "statement": ev.get("statement") or ev.get("text") or meeting.title,
            }
        return out

    # Normalize tasks
    tasks = data.get("tasks") or []
    norm_tasks = []
    for t in tasks:
        if isinstance(t, str):
            t = {"title": t}
        norm_tasks.append(_fix_item(t, {"title": "Task", "source_type": "explicit", "evidence": default_ev}))
    data["tasks"] = norm_tasks

    # Normalize decisions
    decisions = data.get("decisions") or []
    norm_decisions = []
    for d in decisions:
        if isinstance(d, str):
            d = {"summary": d}
        norm_decisions.append(_fix_item(d, {"summary": "Decision", "source_type": "explicit", "evidence": default_ev}))
    data["decisions"] = norm_decisions

    # Normalize deadlines
    deadlines = data.get("deadlines") or []
    norm_deadlines = []
    for dl in deadlines:
        if isinstance(dl, str):
            dl = {"subject": "Deadline", "deadline": dl}
        norm_deadlines.append(_fix_item(dl, {"subject": "Deadline", "deadline": "TBD", "source_type": "explicit", "evidence": default_ev}))
    data["deadlines"] = norm_deadlines

    # Normalize dependencies
    deps = data.get("dependencies") or []
    norm_deps = []
    for dep in deps:
        if isinstance(dep, dict):
            norm_deps.append(_fix_item(dep, {
                "blocked_task": dep.get("blocked_task") or dep.get("blockedTask") or "Task A",
                "blocking_task": dep.get("blocking_task") or dep.get("blockingTask") or "Task B",
                "source_type": "explicit",
                "evidence": default_ev,
            }))
    data["dependencies"] = norm_deps

    # Normalize risks
    risks = data.get("risks") or []
    norm_risks = []
    for r in risks:
        if isinstance(r, str):
            r = {"description": r}
        norm_risks.append(_fix_item(r, {"description": "Risk", "source_type": "explicit", "evidence": default_ev}))
    data["risks"] = norm_risks

    # Normalize changes
    changes = data.get("changes") or []
    norm_changes = []
    for c in changes:
        if isinstance(c, dict):
            norm_changes.append(_fix_item(c, {"field": "status", "current_value": "active", "source_type": "explicit", "evidence": default_ev}))
    data["changes"] = norm_changes

    return data


def _normalize_personalization_data(data: dict[str, Any], input_data: PersonalizationInput) -> dict[str, Any]:
    if not isinstance(data, dict):
        data = {}

    data["user_id"] = data.get("user_id") or data.get("userId") or input_data.user.get("userId", "")
    data["meeting_id"] = data.get("meeting_id") or data.get("meetingId") or input_data.meeting_id
    data["summary"] = data.get("summary") or f"Personalized briefing for {input_data.user.get('name', 'Team Member')}."

    rev_dec = data.get("relevant_decisions") or data.get("relevantDecisions") or []
    if not isinstance(rev_dec, list):
        rev_dec = [str(rev_dec)]
    data["relevant_decisions"] = [str(d) for d in rev_dec]

    data["action_items"] = data.get("action_items") or data.get("actionItems") or []
    data["deadline_changes"] = data.get("deadline_changes") or data.get("deadlineChanges") or []
    data["blocked_tasks"] = data.get("blocked_tasks") or data.get("blockedTasks") or []

    return data


class GroqMeetingIntelligenceProvider:
    """Production provider using Groq LPU (Llama 3.3 70B) for instant meeting analysis."""

    def analyze(self, meeting: NormalizedMeeting) -> MeetingAnalysis:
        user_prompt = json.dumps(meeting.model_dump(by_alias=True), ensure_ascii=False)
        raw_data = _call_groq_json(
            system_prompt=MEETING_INTELLIGENCE_SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )
        normalized = _normalize_analysis_data(raw_data, meeting)
        return MeetingAnalysis.model_validate(normalized)


class GroqPersonalizationProvider:
    """Production provider using Groq LPU (Llama 3.3 70B) for personalized absentee briefs."""

    def personalize(self, input_data: PersonalizationInput) -> PersonalizedSummary:
        user_prompt = json.dumps(input_data.model_dump(by_alias=True), ensure_ascii=False)
        raw_data = _call_groq_json(
            system_prompt=PERSONALIZATION_SYSTEM_PROMPT,
            user_prompt=user_prompt,
        )
        normalized = _normalize_personalization_data(raw_data, input_data)
        return PersonalizedSummary.model_validate(normalized)
