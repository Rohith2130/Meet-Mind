"""Load deterministic meeting fixtures for downstream AI pipeline tests."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


FIXTURE_DIRECTORY = Path(__file__).resolve().parents[3] / "data" / "mock-meetings"
REQUIRED_FIELDS = (
    "meetingId",
    "projectId",
    "title",
    "date",
    "participants",
    "attendees",
    "speakerNames",
    "transcript",
)


def load_meeting_fixture(
    fixture_name: str, fixture_directory: Path = FIXTURE_DIRECTORY
) -> dict[str, Any]:
    """Load one JSON fixture by filename or filename stem and normalize it."""
    filename = Path(fixture_name).name
    path = fixture_directory / filename
    if path.suffix != ".json":
        path = path.with_suffix(".json")

    with path.open(encoding="utf-8") as fixture_file:
        return normalize_meeting(json.load(fixture_file))


def normalize_meeting(meeting: dict[str, Any]) -> dict[str, Any]:
    """Validate and return a stable representation of a meeting fixture."""
    missing_fields = [field for field in REQUIRED_FIELDS if field not in meeting]
    if missing_fields:
        raise ValueError(f"Meeting fixture is missing required fields: {', '.join(missing_fields)}")

    _require_non_empty_strings(meeting, "meetingId", "projectId", "title")
    normalized_date = _normalize_datetime(meeting["date"])
    participants = _normalize_people(meeting["participants"], "participants", include_role=True)
    attendees = _normalize_people(meeting["attendees"], "attendees", include_role=False)
    speaker_names = _normalize_speaker_names(meeting["speakerNames"])
    transcript = _normalize_transcript(meeting["transcript"], speaker_names)

    return {
        "meetingId": meeting["meetingId"].strip(),
        "projectId": meeting["projectId"].strip(),
        "title": meeting["title"].strip(),
        "date": normalized_date,
        "participants": participants,
        "attendees": attendees,
        "speakerNames": speaker_names,
        "transcript": transcript,
    }


def _require_non_empty_strings(meeting: dict[str, Any], *fields: str) -> None:
    for field in fields:
        if not isinstance(meeting[field], str) or not meeting[field].strip():
            raise ValueError(f"{field} must be a non-empty string.")


def _normalize_datetime(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError("date must be an ISO-8601 string.")

    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError("date must be an ISO-8601 string.") from error

    if parsed.tzinfo is None:
        raise ValueError("date must include a timezone.")

    return parsed.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def _normalize_people(value: Any, field: str, *, include_role: bool) -> list[dict[str, str]]:
    if not isinstance(value, list):
        raise ValueError(f"{field} must be a list.")

    people: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    for person in value:
        if not isinstance(person, dict):
            raise ValueError(f"Each {field} entry must be an object.")
        user_id = person.get("userId")
        name = person.get("name")
        if not isinstance(user_id, str) or not user_id.strip() or not isinstance(name, str) or not name.strip():
            raise ValueError(f"Each {field} entry requires non-empty userId and name values.")
        if user_id in seen_ids:
            continue

        normalized_person = {"userId": user_id.strip(), "name": name.strip()}
        if include_role and isinstance(person.get("role"), str) and person["role"].strip():
            normalized_person["role"] = person["role"].strip()
        people.append(normalized_person)
        seen_ids.add(user_id)

    return people


def _normalize_speaker_names(value: Any) -> list[str]:
    if not isinstance(value, list) or not all(isinstance(name, str) and name.strip() for name in value):
        raise ValueError("speakerNames must be a list of non-empty strings.")

    return list(dict.fromkeys(name.strip() for name in value))


def _normalize_transcript(value: Any, speaker_names: list[str]) -> list[dict[str, str]]:
    if not isinstance(value, list) or not value:
        raise ValueError("transcript must be a non-empty list.")

    segments: list[dict[str, str]] = []
    for segment in value:
        if not isinstance(segment, dict):
            raise ValueError("Each transcript segment must be an object.")
        timestamp = segment.get("timestamp")
        speaker = segment.get("speaker")
        text = segment.get("text")
        if not all(isinstance(item, str) and item.strip() for item in (timestamp, speaker, text)):
            raise ValueError("Transcript segments require non-empty timestamp, speaker, and text values.")
        if speaker.strip() not in speaker_names:
            raise ValueError(f"Transcript speaker is not declared in speakerNames: {speaker}")
        segments.append(
            {"timestamp": timestamp.strip(), "speaker": speaker.strip(), "text": text.strip()}
        )

    return segments
