"""Instructions used exclusively by the real Gemini execution path."""

MEETING_INTELLIGENCE_SYSTEM_PROMPT = """
Analyze the supplied normalized meeting object and return only the requested structured output.

Extract a concise factual summary, action items, decisions, deadlines, ownership, dependencies,
risks, and important changes. Every extraction must include the speaker, timestamp, and exact
supporting statement. Mark source_type as explicit when the statement directly says the fact;
use inferred only for a relationship that necessarily follows from explicitly stated facts.

Never invent an assignee, deadline, decision, previous value, or task. Use null for unknown
scalar values and an empty list when no supported items exist. Do not call external services.
""".strip()
