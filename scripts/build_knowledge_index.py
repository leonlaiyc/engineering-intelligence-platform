"""Parse, chunk, embed and index the knowledge sources.

Usage:
    python scripts/fetch_sources.py            # once: downloads third-party sources to knowledge/raw/
    python scripts/build_knowledge_index.py    # builds knowledge/index/
    python scripts/build_knowledge_index.py --backend hashing --out knowledge/index_hashing   # offline test index

Outputs:
    knowledge/processed/sections.jsonl   parsed sections (public sources only; CC BY-SA / public-domain text)
    knowledge/processed/parse_report.json
    <out>/vectors.npy, chunks.json, manifest.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import asdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.core.config import get_settings  # noqa: E402
from workbench.knowledge.index import Chunk, VectorIndex, build_embedder, chunk_words  # noqa: E402
from workbench.knowledge.ingest import parse_markdown, parse_mediawiki, parse_patent_pdf  # noqa: E402

RAW = ROOT / "knowledge" / "raw"


def load_sections(manifest: dict):
    sections, reports = [], []
    for src in manifest["sources"]:
        sid = src["source_id"]
        if src["content_type"].startswith("image"):
            continue
        if sid.startswith("WIKI-"):
            secs, rep = parse_mediawiki(sid, RAW / f"{sid}.json")
        elif sid.startswith("PAT-"):
            secs, rep = parse_patent_pdf(sid, RAW / f"{sid}.pdf")
        elif src["source_url"].endswith(".md"):
            secs, rep = parse_markdown(sid, ROOT / src["source_url"])
        else:
            raise ValueError(f"no parser for {sid}")
        sections.extend(secs)
        reports.append(asdict(rep))
    return sections, reports


def main() -> None:
    settings = get_settings()["knowledge"]
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default=settings["embedding_backend"])
    ap.add_argument("--model", default=settings["embedding_model"])
    ap.add_argument("--chunk-size", type=int, default=settings["chunk_size_words"])
    ap.add_argument("--overlap", type=int, default=settings["chunk_overlap_words"])
    ap.add_argument("--out", default=settings["index_dir"])
    ap.add_argument("--version", default=settings["index_version"])
    args = ap.parse_args()

    manifest = json.loads((ROOT / "knowledge" / "source_manifest.json").read_text(encoding="utf-8"))
    by_id = {s["source_id"]: s for s in manifest["sources"]}
    sections, reports = load_sections(manifest)

    processed = ROOT / "knowledge" / "processed"
    processed.mkdir(parents=True, exist_ok=True)
    with open(processed / "sections.jsonl", "w", encoding="utf-8") as fh:
        for s in sections:
            fh.write(json.dumps({**asdict(s), "license": by_id[s.source_id]["license"]}, ensure_ascii=False) + "\n")
    (processed / "parse_report.json").write_text(json.dumps(reports, indent=2), encoding="utf-8")

    chunks: list[Chunk] = []
    for s in sections:
        src = by_id[s.source_id]
        for i, piece in enumerate(chunk_words(s.text, args.chunk_size, args.overlap)):
            cid = f"{s.source_id}#p{s.page or 0}-{len([c for c in chunks if c.source_id == s.source_id]):03d}"
            chunks.append(Chunk(chunk_id=cid, source_id=s.source_id, title=src["title"], section=s.section,
                                page=s.page, access_level=src["access_level"], kind="text", text=piece,
                                url=src["source_url"], license=src["license"]))
    captions = json.loads((ROOT / "knowledge" / "image_captions.json").read_text(encoding="utf-8"))
    for img in captions["images"]:
        src = by_id[img["source_id"]]
        chunks.append(Chunk(chunk_id=f"{img['image_id']}#caption", source_id=img["source_id"], title=src["title"],
                            section="Image caption", page=None, access_level=img["access_level"], kind="image_caption",
                            text=img["caption"], url=img["page_url"] or src["source_url"], license=src["license"],
                            image_id=img["image_id"]))

    t0 = time.perf_counter()
    embedder = build_embedder(args.backend, args.model, str(ROOT / settings.get("model_cache_dir", ".cache/fastembed")))
    vectors = embedder.embed_documents([f"{c.title}. {c.section}. {c.text}" for c in chunks])
    elapsed = time.perf_counter() - t0
    idx = VectorIndex(chunks, vectors, {})
    idx.manifest = {
        "index_version": args.version,
        "embedding_backend": args.backend,
        "embedding_model": embedder.name,
        "dim": int(vectors.shape[1]),
        "chunk_size_words": args.chunk_size,
        "chunk_overlap_words": args.overlap,
        "n_chunks": len(chunks),
        "n_chunks_by_access_level": {lvl: sum(c.access_level == lvl for c in chunks) for lvl in ("general", "restricted")},
        "sources": sorted({c.source_id for c in chunks}),
        "built_at": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "embed_seconds": round(elapsed, 2),
        "content_hash": idx.content_hash(),
    }
    out = ROOT / args.out
    idx.save(out)
    print(json.dumps({k: v for k, v in idx.manifest.items() if k != "content_hash"}, indent=1))
    for r in reports:
        print(r["source_id"], r["sections"], "sections", r["words"], "words", r["issues"][-1:] if r["issues"] else "")


if __name__ == "__main__":
    main()
