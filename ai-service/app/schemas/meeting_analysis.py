"""Validated input and output contracts for meeting intelligence."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Person(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    user_id: str = Field(alias="userId")
    name: str
    role: str | None = None


class TranscriptSegment(BaseModel):
    timestamp: str
    speaker: str
    text: str


class NormalizedMeeting(BaseModel):
    """Canonical meeting input produced by the fixture loader or ingestion service."""

    model_config = ConfigDict(populate_by_name=True)

    meeting_id: str = Field(alias="meetingId")
    project_id: str = Field(alias="projectId")
    title: str
    date: str
    participants: list[Person]
    attendees: list[Person]
    speaker_names: list[str] = Field(alias="speakerNames")
    transcript: list[TranscriptSegment]


class Evidence(BaseModel):
    speaker: str
    timestamp: str
    statement: str


class TaskExtraction(BaseModel):
    title: str
    description: str | None = None
    assignee: str | None = None
    deadline: str | None = None
    status: str | None = None
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class DecisionExtraction(BaseModel):
    summary: str
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class DeadlineExtraction(BaseModel):
    subject: str
    deadline: str
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class DependencyExtraction(BaseModel):
    blocked_task: str
    blocking_task: str
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class RiskExtraction(BaseModel):
    description: str
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class ChangeExtraction(BaseModel):
    field: str
    previous_value: str | None = None
    current_value: str
    source_type: Literal["explicit", "inferred"]
    evidence: Evidence


class MeetingAnalysis(BaseModel):
    meeting_id: str
    project_id: str
    summary: str | None = None
    tasks: list[TaskExtraction] = Field(default_factory=list)
    decisions: list[DecisionExtraction] = Field(default_factory=list)
    deadlines: list[DeadlineExtraction] = Field(default_factory=list)
    dependencies: list[DependencyExtraction] = Field(default_factory=list)
    risks: list[RiskExtraction] = Field(default_factory=list)
    changes: list[ChangeExtraction] = Field(default_factory=list)
