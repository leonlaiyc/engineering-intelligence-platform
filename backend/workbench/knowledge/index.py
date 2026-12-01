"""Chunking, embeddings and a small permission-aware vector index.

Why a NumPy flat index instead of Chroma or FAISS: the corpus is a few hundred
chunks, so exact cosine search over a float32 matrix takes well under a
millisecond and needs no extra service or native dependency. Filtering is done
by selecting the authorised rows *before* any similarity is computed, so
unauthorised chunks are never scored, ranked or returned. The index is a pair of
versioned files (vectors .npy + chunk metadata .json) plus a manifest that
records the embedding model, chunk parameters and a content hash.
"""
from __future__ import annotations

import hashlib
import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Iterable, Protocol

import numpy as np


# ---------------------------------------------------------------------------
# Chunking
# ---------------------------------------------------------------------------
@dataclass
class Chunk:
    chunk_id: str
    source_id: str
    title: str
    section: str
    page: int | None
    access_level: str
    kind: str                 # "text" | "image_caption"
    text: str
    url: str
    license: str
    image_id: str | None = None


def chunk_words(text: str, size: int, overlap: int) -> list[str]:
    """Sentence-aware word windows: windows end at a sentence boundary when one is near."""
    words = text.split()
    if len(words) <= size:
        return [" ".join(words)]
    chunks, start = [], 0
    while start < len(words):
        end = min(len(words), start + size)
        if end < len(words):
            # pull the end back to the last sentence end within the final 30% of the window
            for j in range(end, start + int(size * 0.7), -1):
                if re.search(r"[.!?]$", words[j - 1]):
                    end = j
                    break
        chunks.append(" ".join(words[start:end]))
        if end >= len(words):
            break
        start = max(end - overlap, start + 1)
    return chunks


# ---------------------------------------------------------------------------
# Embeddings
# ---------------------------------------------------------------------------
class Embedder(Protocol):
    name: str
    dim: int

    def embed_documents(self, texts: list[str]) -> np.ndarray: ...

    def embed_query(self, text: str) -> np.ndarray: ...


def _normalise(m: np.ndarray) -> np.ndarray:
    m = np.asarray(m, dtype=np.float32)
    norms = np.linalg.norm(m, axis=-1, keepdims=True)
    return m / np.clip(norms, 1e-12, None)


class FastEmbedEmbedder:
    """Local multilingual sentence embeddings (ONNX via fastembed). Runs on CPU, no API cost."""

    def __init__(self, model: str, cache_dir: str | None = None):
        from fastembed import TextEmbedding

        self.name = model
        self._model = TextEmbedding(model_name=model, cache_dir=cache_dir)
        self.dim = len(next(iter(self._model.embed(["dimension probe"]))))

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        return _normalise(np.array(list(self._model.embed(texts))))

    def embed_query(self, text: str) -> np.ndarray:
        return _normalise(np.array(list(self._model.embed([text])))[0])


class HashingEmbedder:
    """Deterministic character n-gram hashing embedder.

    Offline fallback used by unit tests that check access control and plumbing.
    It is NOT a semantic model and is never used for reported retrieval quality.
    """

    def __init__(self, dim: int = 512):
        self.name = f"hashing-char3-{dim}"
        self.dim = dim

    def _vec(self, text: str) -> np.ndarray:
        v = np.zeros(self.dim, dtype=np.float32)
        t = f"  {text.lower()}  "
        for i in range(len(t) - 2):
            h = int(hashlib.md5(t[i:i + 3].encode()).hexdigest()[:8], 16)
            v[h % self.dim] += 1.0
        return v

    def embed_documents(self, texts: list[str]) -> np.ndarray:
        return _normalise(np.stack([self._vec(t) for t in texts]))

    def embed_query(self, text: str) -> np.ndarray:
        return _normalise(self._vec(text))


def build_embedder(backend: str, model: str, cache_dir: str | None = None) -> Embedder:
    if backend == "hashing":
        return HashingEmbedder()
    return FastEmbedEmbedder(model, cache_dir)


# ---------------------------------------------------------------------------
# Index
# ---------------------------------------------------------------------------
@dataclass
class Hit:
    chunk: Chunk
    score: float
    rank: int


class VectorIndex:
    def __init__(self, chunks: list[Chunk], vectors: np.ndarray, manifest: dict, normalise: bool = True):
        assert len(chunks) == len(vectors)
        self.chunks = chunks
        self.vectors = _normalise(vectors) if normalise else np.asarray(vectors, dtype=np.float32)
        self.manifest = manifest
        self._levels = np.array([c.access_level for c in chunks])
        self._sources = np.array([c.source_id for c in chunks])

    # -- persistence -----------------------------------------------------------
    def save(self, directory: Path) -> None:
        directory.mkdir(parents=True, exist_ok=True)
        np.save(directory / "vectors.npy", self.vectors)
        (directory / "chunks.json").write_text(json.dumps([asdict(c) for c in self.chunks], ensure_ascii=False, indent=1),
                                               encoding="utf-8")
        (directory / "manifest.json").write_text(json.dumps(self.manifest, indent=2), encoding="utf-8")

    @classmethod
    def load(cls, directory: Path) -> "VectorIndex":
        chunks = [Chunk(**c) for c in json.loads((directory / "chunks.json").read_text(encoding="utf-8"))]
        vectors = np.load(directory / "vectors.npy")
        manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
        idx = cls(chunks, vectors, manifest, normalise=False)   # stored vectors are already unit length
        if idx.content_hash() != manifest.get("content_hash"):
            raise ValueError("index content hash mismatch: rebuild with scripts/build_knowledge_index.py")
        return idx

    def content_hash(self) -> str:
        h = hashlib.sha256()
        for c in self.chunks:
            h.update(json.dumps(asdict(c), sort_keys=True, ensure_ascii=False).encode())
        h.update(np.ascontiguousarray(self.vectors, dtype=np.float32).tobytes())
        return h.hexdigest()

    # -- search ------------------------------------------------------------------
    def authorised_rows(self, allowed_levels: Iterable[str], source_filter: Iterable[str] | None = None,
                        kind: str | None = None) -> np.ndarray:
        """Row indices the caller may search. Computed before any scoring."""
        mask = np.isin(self._levels, list(allowed_levels))
        if source_filter is not None:
            mask &= np.isin(self._sources, list(source_filter))
        if kind is not None:
            mask &= np.array([c.kind == kind for c in self.chunks])
        return np.flatnonzero(mask)

    def search(self, query_vec: np.ndarray, allowed_levels: Iterable[str], top_k: int,
               source_filter: Iterable[str] | None = None, kind: str | None = None) -> list[Hit]:
        rows = self.authorised_rows(allowed_levels, source_filter, kind)
        if rows.size == 0:
            return []
        sub = self.vectors[rows]                       # only authorised vectors are touched
        scores = sub @ _normalise(query_vec)
        order = np.argsort(-scores)[:top_k]
        return [Hit(self.chunks[int(rows[i])], float(scores[i]), r + 1) for r, i in enumerate(order)]
