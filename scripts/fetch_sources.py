"""Download the third-party knowledge sources listed in knowledge/source_manifest.json.

Raw downloads go to knowledge/raw/ (git-ignored). Each file's SHA-256 is printed
and stored in knowledge/raw/checksums.json so a rebuild can be compared.

Usage: python scripts/fetch_sources.py
"""
from __future__ import annotations

import hashlib
import json
import time
import urllib.parse
from pathlib import Path

import httpx  # uses the certifi CA bundle

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "knowledge" / "raw"
UA = "EquipmentInvestigationWorkbench/0.1 (portfolio research demo; python-httpx)"


def get(url: str, attempts: int = 4) -> bytes:
    """GET with polite retries: honours Retry-After on 429/503 (Wikimedia rate limits)."""
    for attempt in range(attempts):
        resp = httpx.get(url, headers={"User-Agent": UA}, timeout=60, follow_redirects=True)
        if resp.status_code in (429, 503) and attempt < attempts - 1:
            wait = float(resp.headers.get("retry-after", 5 * (attempt + 1)))
            time.sleep(min(wait, 60))
            continue
        resp.raise_for_status()
        return resp.content
    raise RuntimeError("unreachable")


def main() -> None:
    manifest = json.loads((ROOT / "knowledge" / "source_manifest.json").read_text(encoding="utf-8"))
    RAW.mkdir(parents=True, exist_ok=True)
    sums = {}
    for src in manifest["sources"]:
        fetch = src.get("fetch")
        if not fetch:
            continue
        sid = src["source_id"]
        if fetch["kind"] == "mediawiki_parse":
            q = urllib.parse.urlencode({"action": "parse", "oldid": fetch["oldid"], "prop": "text|revid|displaytitle",
                                        "format": "json", "formatversion": 2})
            data = get(f"https://en.wikipedia.org/w/api.php?{q}")
            path = RAW / f"{sid}.json"
        elif fetch["kind"] == "download":
            data = get(fetch["url"])
            path = RAW / f"{sid}{Path(urllib.parse.urlparse(fetch['url']).path).suffix}"
        elif fetch["kind"] == "commons_file":
            q = urllib.parse.urlencode({"action": "query", "titles": fetch["file"], "prop": "imageinfo",
                                        "iiprop": "url|extmetadata", "format": "json", "formatversion": 2})
            info = json.loads(get(f"https://commons.wikimedia.org/w/api.php?{q}"))
            ii = info["query"]["pages"][0]["imageinfo"][0]
            (RAW / f"{sid}.meta.json").write_text(json.dumps(ii, indent=2), encoding="utf-8")
            # The image itself is displayed by linking to Wikimedia Commons, so the download is optional.
            # upload.wikimedia.org may answer 429 to automated clients; we stop rather than retry around it.
            try:
                data = get(ii["url"].split("?")[0], attempts=1)
            except httpx.HTTPStatusError as exc:
                print(f"{sid:20s} image download skipped ({exc.response.status_code}); metadata saved, image linked from Commons")
                continue
            path = RAW / f"{sid}{Path(urllib.parse.urlparse(ii['url']).path).suffix}"
        else:
            raise ValueError(fetch["kind"])
        path.write_bytes(data)
        sums[path.name] = hashlib.sha256(data).hexdigest()
        print(f"{sid:20s} {len(data):>9,d} bytes  {sums[path.name][:16]}  -> {path.relative_to(ROOT)}")
    (RAW / "checksums.json").write_text(json.dumps(sums, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
