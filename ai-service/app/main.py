"""FastAPI entry point for Meeting Intelligence analysis."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException

from app.agents.jira_agent import JiraAgent
from app.agents.meeting_intelligence_agent import MeetingIntelligenceAgent
from app.agents.personalization_agent import (
    DeterministicMockPersonalizationProvider,
    PersonalizationAgent,
)
from app.schemas.context_retrieval import ContextRetrievalRequest, RetrievedContext
from app.schemas.jira_sync import JiraSyncRequest, JiraSyncResult
from app.schemas.meeting_analysis import MeetingAnalysis, NormalizedMeeting
from app.schemas.personalization import (
    MeetingPersonalizationRequest,
    MeetingPersonalizationResponse,
)
from app.services.context_retrieval_service import ContextRetrievalService


app = FastAPI(title="MeetMind AI Service")


@app.post("/analyze-meeting", response_model=MeetingAnalysis)
def analyze_meeting(meeting: NormalizedMeeting) -> MeetingAnalysis:
    """Analyze a normalized meeting with the configured Gemini provider."""
    try:
        return MeetingIntelligenceAgent().analyze(meeting)
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@app.post("/retrieve-context", response_model=RetrievedContext)
def retrieve_context(request: ContextRetrievalRequest) -> RetrievedContext:
    """Retrieve grounded project context combining MongoDB state, Qdrant memory, and meeting context."""
    try:
        service = ContextRetrievalService()
        return service.retrieve_context(
            project_id=request.project_id,
            meeting_id=request.meeting_id,
            query=request.query,
            limit=request.limit,
        )
    except ValueError as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"{type(error).__name__}: {str(error)}") from error
    except Exception as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(error).__name__}: {str(error)}") from error


@app.post("/sync-jira", response_model=JiraSyncResult)
def sync_jira(request: JiraSyncRequest) -> JiraSyncResult:
    """Synchronize grounded meeting context tasks with Jira issues."""
    try:
        retrieval_service = ContextRetrievalService()
        context = retrieval_service.retrieve_context(
            project_id=request.project_id,
            meeting_id=request.meeting_id,
        )
        agent = JiraAgent()
        return agent.sync(
            context=context,
            jira_project_key=request.jira_project_key,
        )
    except ValueError as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"{type(error).__name__}: {str(error)}") from error
    except Exception as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(error).__name__}: {str(error)}") from error


@app.post("/personalize-meeting", response_model=MeetingPersonalizationResponse)
def personalize_meeting(request: MeetingPersonalizationRequest) -> MeetingPersonalizationResponse:
    """Generate personalized meeting summaries for meeting participants."""
    try:
        agent = PersonalizationAgent(provider=DeterministicMockPersonalizationProvider())
        summaries = agent.generate_meeting_personalizations(
            project_id=request.project_id,
            meeting_id=request.meeting_id,
            target_user_ids=request.target_user_ids,
        )
        return MeetingPersonalizationResponse(
            meetingId=request.meeting_id,
            projectId=request.project_id,
            summaries=summaries,
        )
    except ValueError as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"{type(error).__name__}: {str(error)}") from error
    except Exception as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(error).__name__}: {str(error)}") from error


@app.post("/api/meetings/process")
@app.post("/process-meeting")
def process_meeting(request: dict[str, Any]) -> dict[str, Any]:
    """Execute the end-to-end meeting intelligence pipeline for dynamic or fixture meetings."""
    try:
        import os
        from app.pipeline import MeetingIntelligencePipeline

        live = request.get("live")
        if live is None:
            live = os.getenv("MEETMIND_LIVE_MODE", "false").lower() in ("true", "1", "yes")

        dry_run = request.get("dryRun")
        if dry_run is None:
            dry_run = os.getenv("JIRA_DRY_RUN", "true").lower() in ("true", "1", "yes")

        pipeline = MeetingIntelligencePipeline(live=live, dry_run=dry_run)
        return pipeline.process(meeting_input=request)
    except ValueError as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=400, detail=f"{type(error).__name__}: {str(error)}") from error
    except Exception as error:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"{type(error).__name__}: {str(error)}") from error
