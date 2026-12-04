"""Pydantic schemas for Phase 13 Email Automation."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class EmailDeliveryStatus(BaseModel):
    """Result of an email dispatch attempt."""

    model_config = ConfigDict(populate_by_name=True)

    recipient: str
    status: str  # "sent" | "failed"
    error: str | None = None
