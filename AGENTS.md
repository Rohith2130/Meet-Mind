# Meeting Intelligence and Project Execution Agent

## Architecture

- `backend/` is the main application backend. It uses Node.js, Express.js, MongoDB/Mongoose, and JavaScript to provide REST APIs, authentication, and application/business logic.
- `ai-service/` is a Python FastAPI service for AI agents and AI tools. It uses Strands Agents SDK for agent orchestration and Gemini as the LLM.
- MongoDB stores structured project and application state.
- Qdrant stores semantic meeting memory.
- Redis and BullMQ will handle background jobs in a later implementation phase.
- Jira will be integrated later through explicit tools.
- `data/` contains mock meetings, generated context, and fixtures.
- `docs/` contains project documentation.

## Constraints

- Do not introduce TypeScript; use JavaScript for the Node.js backend.
- Do not add unnecessary frameworks.
- Do not add n8n.
- Do not implement Whisper, pyannote, Jira integration, or a frontend yet.
- Do not add business functionality during repository initialization.
- Do not invent, commit, or hard-code external credentials or secrets.
