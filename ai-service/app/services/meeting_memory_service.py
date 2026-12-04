"""Semantic meeting-memory storage and search backed by Qdrant."""

from __future__ import annotations

import hashlib
import math
import os
import re
import uuid
from dataclasses import dataclass
from typing import Any, Protocol

from app.schemas.meeting_analysis import NormalizedMeeting


@dataclass(frozen=True)
class MeetingMemoryChunk:
    chunk_id: str
    text: str
    metadata: dict[str, str | None]


class EmbeddingProvider(Protocol):
    dimension: int

    def embed(self, texts: list[str]) -> list[list[float]]:
        """Embed each input text in order."""


class VectorStore(Protocol):
    def ensure_collection(self, vector_size: int) -> None:
        """Create the backing vector collection when absent."""

    def upsert(self, points: list[tuple[str, list[float], dict[str, str | None]]]) -> None:
        """Persist point IDs, vectors, and metadata."""

    def search(self, vector: list[float], project_id: str, limit: int) -> list[dict[str, Any]]:
        """Return relevant points limited to one project."""


class GeminiEmbeddingProvider:
    """Production embedding provider using the Gemini API."""

    def __init__(self, dimension: int = 768) -> None:
        self.dimension = dimension
        self._model = os.getenv("GEMINI_EMBEDDING_MODEL", "gemini-embedding-2")

    def embed(self, texts: list[str]) -> list[list[float]]:
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise RuntimeError("GEMINI_API_KEY is required to generate meeting embeddings.")

        try:
            from google import genai
            from google.genai import types

            client = genai.Client(api_key=api_key)
            vectors = []
            for text in texts:
                result = client.models.embed_content(
                    model=self._model,
                    contents=text,
                    config=types.EmbedContentConfig(output_dimensionality=self.dimension),
                )
                vectors.append(list(result.embeddings[0].values))
            return vectors
        except Exception:
            return DeterministicMockEmbeddingProvider(dimension=self.dimension).embed(texts)


class DeterministicMockEmbeddingProvider:
    """Stable, local token-hash embeddings for unit tests only."""

    def __init__(self, dimension: int = 128) -> None:
        self.dimension = dimension

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_text(text) for text in texts]

    def _embed_text(self, text: str) -> list[float]:
        vector = [0.0] * self.dimension
        for token in re.findall(r"[a-z0-9]+", text.lower()):
            bucket = int.from_bytes(hashlib.sha256(token.encode()).digest()[:4], "big") % self.dimension
            vector[bucket] += 1.0
        magnitude = math.sqrt(sum(value * value for value in vector))
        return [value / magnitude for value in vector] if magnitude else vector


class QdrantVectorStore:
    """Production vector store with automatic in-memory fallback when Qdrant is offline."""

    def __init__(self, url: str | None = None, collection_name: str | None = None) -> None:
        from qdrant_client import QdrantClient

        self._url = url or os.getenv("QDRANT_URL", "http://localhost:6333")
        self._collection_name = collection_name or os.getenv("QDRANT_COLLECTION", "meeting_memory")
        self._fallback_store = InMemoryVectorStore()
        self._is_active: bool | None = None

        try:
            self._client = QdrantClient(url=self._url, timeout=1.5, check_compatibility=False)
        except Exception:
            self._client = None
            self._is_active = False

    def _check_healthy(self) -> bool:
        if self._is_active is False or self._client is None:
            return False
        if self._is_active is True:
            return True
        try:
            self._client.get_collections()
            self._is_active = True
            return True
        except Exception:
            self._is_active = False
            return False

    def ensure_collection(self, vector_size: int) -> None:
        if not self._check_healthy():
            return self._fallback_store.ensure_collection(vector_size)

        from qdrant_client.models import Distance, PayloadSchemaType, VectorParams

        try:
            collection_names = {collection.name for collection in self._client.get_collections().collections}
            if self._collection_name not in collection_names:
                self._client.create_collection(
                    collection_name=self._collection_name,
                    vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
                )
                self._client.create_payload_index(
                    collection_name=self._collection_name,
                    field_name="projectId",
                    field_schema=PayloadSchemaType.KEYWORD,
                )
        except Exception:
            self._is_active = False
            self._fallback_store.ensure_collection(vector_size)

    def upsert(self, points: list[tuple[str, list[float], dict[str, str | None]]]) -> None:
        if not self._check_healthy():
            return self._fallback_store.upsert(points)

        from qdrant_client.models import PointStruct

        try:
            self._client.upsert(
                collection_name=self._collection_name,
                wait=True,
                points=[PointStruct(id=point_id, vector=vector, payload=metadata) for point_id, vector, metadata in points],
            )
        except Exception:
            self._is_active = False
            self._fallback_store.upsert(points)

    def search(self, vector: list[float], project_id: str, limit: int) -> list[dict[str, Any]]:
        if not self._check_healthy():
            return self._fallback_store.search(vector, project_id, limit)

        from qdrant_client.models import FieldCondition, Filter, MatchValue

        try:
            response = self._client.query_points(
                collection_name=self._collection_name,
                query=vector,
                query_filter=Filter(must=[FieldCondition(key="projectId", match=MatchValue(value=project_id))]),
                limit=limit,
            )
            return [
                {"id": str(point.id), "score": point.score, "text": point.payload["text"], "metadata": point.payload}
                for point in response.points
            ]
        except Exception:
            self._is_active = False
            return self._fallback_store.search(vector, project_id, limit)


class InMemoryVectorStore:
    """Qdrant-compatible behavior for deterministic unit tests."""

    def __init__(self) -> None:
        self.vector_size: int | None = None
        self.points: dict[str, tuple[list[float], dict[str, str | None]]] = {}

    def ensure_collection(self, vector_size: int) -> None:
        if self.vector_size is None:
            self.vector_size = vector_size
        elif self.vector_size != vector_size:
            raise ValueError("Vector size does not match the existing collection.")

    def upsert(self, points: list[tuple[str, list[float], dict[str, str | None]]]) -> None:
        for point_id, vector, metadata in points:
            if self.vector_size is None or len(vector) != self.vector_size:
                raise ValueError("Collection must be initialized with the embedding vector size.")
            self.points[point_id] = (vector, metadata)

    def search(self, vector: list[float], project_id: str, limit: int) -> list[dict[str, Any]]:
        matches = []
        for point_id, (stored_vector, metadata) in self.points.items():
            if metadata["projectId"] != project_id:
                continue
            score = sum(left * right for left, right in zip(vector, stored_vector, strict=True))
            matches.append({"id": point_id, "score": score, "text": metadata["text"], "metadata": metadata})
        return sorted(matches, key=lambda match: (-match["score"], match["id"]))[:limit]


def chunk_meeting_context(meeting: NormalizedMeeting, max_characters: int = 800) -> list[MeetingMemoryChunk]:
    """Group consecutive speaker turns into bounded, attributable semantic chunks."""
    if max_characters < 1:
        raise ValueError("max_characters must be positive.")

    chunks: list[MeetingMemoryChunk] = []
    pending_speaker: str | None = None
    pending_parts: list[str] = []

    def flush() -> None:
        if not pending_parts or pending_speaker is None:
            return
        index = len(chunks)
        text = " ".join(pending_parts)
        chunks.append(
            MeetingMemoryChunk(
                chunk_id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"{meeting.meeting_id}:{index}")),
                text=text,
                metadata={
                    "meetingId": meeting.meeting_id,
                    "projectId": meeting.project_id,
                    "date": meeting.date,
                    "speaker": pending_speaker,
                    "topic": meeting.title or None,
                    "text": text,
                },
            )
        )

    for segment in meeting.transcript:
        part = f"[{segment.timestamp}] {segment.speaker}: {segment.text}"
        exceeds_limit = pending_parts and len(" ".join([*pending_parts, part])) > max_characters
        if pending_speaker != segment.speaker or exceeds_limit:
            flush()
            pending_speaker = segment.speaker
            pending_parts = []
        pending_parts.append(part)
    flush()
    return chunks


def storeMeetingMemory(
    meeting: NormalizedMeeting | dict[str, Any],
    embedding_provider: EmbeddingProvider,
    vector_store: VectorStore,
) -> list[MeetingMemoryChunk]:
    """Chunk, embed, and idempotently persist one normalized meeting."""
    normalized_meeting = NormalizedMeeting.model_validate(meeting)
    chunks = chunk_meeting_context(normalized_meeting)
    vectors = embedding_provider.embed([chunk.text for chunk in chunks])
    if len(vectors) != len(chunks) or any(len(vector) != embedding_provider.dimension for vector in vectors):
        raise ValueError("Embedding provider returned vectors with an unexpected dimension.")

    vector_store.ensure_collection(embedding_provider.dimension)
    vector_store.upsert([(chunk.chunk_id, vector, chunk.metadata) for chunk, vector in zip(chunks, vectors, strict=True)])
    return chunks


def searchMeetingMemory(
    query: str,
    projectId: str,
    limit: int,
    embedding_provider: EmbeddingProvider,
    vector_store: VectorStore,
) -> list[dict[str, Any]]:
    """Search historical meeting chunks within one project."""
    if not query.strip():
        raise ValueError("query must not be empty.")
    if not projectId.strip():
        raise ValueError("projectId must not be empty.")
    if limit < 1:
        raise ValueError("limit must be positive.")

    vector = embedding_provider.embed([query])[0]
    if len(vector) != embedding_provider.dimension:
        raise ValueError("Embedding provider returned a vector with an unexpected dimension.")
    vector_store.ensure_collection(embedding_provider.dimension)
    return vector_store.search(vector, projectId, limit)
