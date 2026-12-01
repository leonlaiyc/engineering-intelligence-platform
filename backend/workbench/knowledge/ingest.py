"""Document parsing and validation for the knowledge base.

Turns each source in knowledge/source_manifest.json into a list of sections
``{source_id, section, page, text}``. Parsing rules are source-type specific and
deliberately conservative: anything that is not body text (navigation boxes,
reference lists, edit links, drawing pages) is dropped, and each source must
pass simple validation checks before it can be indexed.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path


@dataclass
class Section:
    source_id: str
    section: str
    text: str
    page: int | None = None


@dataclass
class ParseReport:
    source_id: str
    sections: int
    words: int
    issues: list[str] = field(default_factory=list)
    repairs: dict[str, int] = field(default_factory=dict)


# ---------------------------------------------------------------------------
# MediaWiki HTML
# ---------------------------------------------------------------------------
SKIP_SECTIONS = {"references", "see also", "external links", "further reading", "notes", "bibliography", "contents"}
_SKIP_CLASSES = ("mw-editsection", "reference", "reflist", "navbox", "infobox", "hatnote", "metadata",
                 "mw-empty-elt", "thumb", "gallery", "noprint", "ambox", "sidebar", "shortdescription", "toc")


class _WikiParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.sections: list[tuple[str, list[str]]] = [("Introduction", [])]
        self.skip_depth = 0
        self.stack: list[tuple[str, bool]] = []
        self.in_heading = False
        self.heading_buf: list[str] = []
        self.block_buf: list[str] | None = None

    def handle_starttag(self, tag, attrs):
        if tag in ("br", "img", "hr", "meta", "link", "input", "wbr"):
            return
        cls = dict(attrs).get("class", "") or ""
        skip = tag in ("style", "script", "table", "sup", "figure") or any(c in cls.split() for c in _SKIP_CLASSES)
        self.stack.append((tag, skip))
        if skip:
            self.skip_depth += 1
            return
        if self.skip_depth:
            return
        if tag in ("h2", "h3"):
            self.in_heading, self.heading_buf = True, []
        elif tag in ("p", "li", "dd"):
            self.block_buf = []

    def handle_endtag(self, tag):
        if tag in ("br", "img", "hr", "meta", "link", "input", "wbr"):
            return
        while self.stack:
            t, skip = self.stack.pop()
            if skip:
                self.skip_depth -= 1
            if t == tag:
                break
        if self.skip_depth:
            return
        if tag in ("h2", "h3") and self.in_heading:
            self.in_heading = False
            title = " ".join("".join(self.heading_buf).split())
            self.sections.append((title, []))
        elif tag in ("p", "li", "dd") and self.block_buf is not None:
            text = " ".join("".join(self.block_buf).split())
            if text:
                self.sections[-1][1].append(text)
            self.block_buf = None

    def handle_data(self, data):
        if self.skip_depth:
            return
        if self.in_heading:
            self.heading_buf.append(data)
        elif self.block_buf is not None:
            self.block_buf.append(data)


def parse_mediawiki(source_id: str, raw_json: Path) -> tuple[list[Section], ParseReport]:
    payload = json.loads(raw_json.read_text(encoding="utf-8"))
    html = payload["parse"]["text"]
    p = _WikiParser()
    p.feed(html)
    sections, report = [], ParseReport(source_id, 0, 0)
    current_h2 = None
    for title, paras in p.sections:
        if title.lower() in SKIP_SECTIONS:
            current_h2 = "skip"
            continue
        if not paras:
            continue
        text = "\n".join(paras)
        text = re.sub(r"\[\s*(?:\d+|citation needed|[a-z])\s*\]", "", text)   # leftover bracket markers
        sections.append(Section(source_id, title, text))
    report.sections = len(sections)
    report.words = sum(len(s.text.split()) for s in sections)
    if report.words < 300:
        report.issues.append("too little text extracted")
    return sections, report


# ---------------------------------------------------------------------------
# Patent PDF (OCR text layer)
# ---------------------------------------------------------------------------
# OCR in this PDF renders the 'fi' and 'fl' ligatures as '?'. The repair table
# lists the words actually observed in the document (see EXPERIMENT_LOG EXP-001).
LIGATURE_REPAIRS = {
    "?ow": "flow", "?ows": "flows", "?owing": "flowing", "?owed": "flowed", "out?ow": "outflow",
    "in?ow": "inflow", "?uid": "fluid", "?uctuations": "fluctuations", "?uctuation": "fluctuation",
    "?rst": "first", "?nal": "final", "?nally": "finally", "?ll": "fill", "?lled": "filled",
    "?xed": "fixed", "?gure": "figure", "?g": "fig", "con?gured": "configured", "con?guration": "configuration",
    "speci?c": "specific", "speci?cally": "specifically", "speci?ed": "specified", "signi?cant": "significant",
    "signi?cantly": "significantly", "suf?cient": "sufficient", "suf?ciently": "sufficiently",
    "ef?cient": "efficient", "ef?ciency": "efficiency", "dif?cult": "difficult", "de?ned": "defined",
    "de?ne": "define", "de?nes": "defines", "pro?le": "profile", "pro?les": "profiles", "?at": "flat",
    "modi?cations": "modifications", "modi?ed": "modified", "?eld": "field", "identi?ed": "identified",
    "butter?y": "butterfly", "di?erent": "different", "di?erence": "difference", "?tted": "fitted",
    "re?ecting": "reflecting", "?gures": "figures", "mass-?ow": "mass-flow", "e?ect": "effect", "e?ects": "effects",
    "bene?t": "benefit", "bene?ts": "benefits", "in?uence": "influence", "re?ect": "reflect",
    "re?ects": "reflects", "?ne": "fine", "?ow-rate": "flow-rate", "?ows.": "flows.",
}
_HEADER_RE = re.compile(r"^\s*(?:5[\.,]\s?75\s?8[\.,]\s?6\s?8\s?0|U\.?S\.? Patent.*|\d{1,2})\s*$")
_SECTION_HEADS = [
    ("BACKGROUND OF THE INVENTION", "Background of the Invention"),
    ("SUMMARY OF THE INVENTION", "Summary of the Invention"),
    ("BRIEF DESCRIPTION OF THE DRAWINGS", "Brief Description of the Drawings"),
    ("DETAILED DESCRIPTION", "Detailed Description"),
    ("We claim:", "Claims"),
]


def _repair_ligatures(text: str, counts: dict[str, int]) -> str:
    def fix(m: re.Match) -> str:
        token = m.group(0)
        word = token.rstrip(".")
        tail = token[len(word):]
        key = word.lower()
        if key in LIGATURE_REPAIRS:
            counts["ligature_repaired"] = counts.get("ligature_repaired", 0) + 1
            rep = LIGATURE_REPAIRS[key]
            return (rep.capitalize() if word[0].isupper() else rep) + tail
        counts["ligature_unresolved"] = counts.get("ligature_unresolved", 0) + 1
        return token
    return re.sub(r"[A-Za-z\-]*\?[A-Za-z\-\.]*", lambda m: fix(m) if re.search(r"[A-Za-z]", m.group(0).replace("?", "")) else m.group(0), text)


def parse_patent_pdf(source_id: str, pdf_path: Path) -> tuple[list[Section], ParseReport]:
    from pypdf import PdfReader

    reader = PdfReader(str(pdf_path))
    report = ParseReport(source_id, 0, 0)
    counts: dict[str, int] = {}
    pages = []
    for i, page in enumerate(reader.pages, start=1):
        raw = page.extract_text() or ""
        if len(raw) < 1500:      # drawing sheets carry only reference numerals
            report.issues.append(f"page {i}: skipped (drawing sheet, {len(raw)} chars)")
            continue
        if i == 1:
            # The front-page OCR interleaves the bibliographic columns with the abstract
            # (e.g. "A mum and apparatus ... equip~"), so it is excluded rather than indexed as noise.
            report.issues.append("page 1: skipped (front page OCR interleaves columns; abstract not recoverable)")
            continue
        lines = [ln for ln in raw.splitlines() if not _HEADER_RE.match(ln)]
        text = "\n".join(lines)
        text = re.sub(r"(\w)-\s*\n\s*([a-z])", r"\1\2", text)   # explicit hyphenation across lines
        text = " ".join(text.split())
        # Known OCR limits that are NOT repaired (documented in EXPERIMENT_LOG EXP-001): words split across
        # lines without a hyphen ("pro cessing") and commas rendered as periods ("Thus. it is").
        text = _repair_ligatures(text, counts)
        pages.append((i, text))
    report.repairs = counts
    # Split into sections by headings, keeping the page where each piece starts.
    sections: list[Section] = []
    current = "Background of the Invention"
    for page_no, text in pages:
        pieces = [(current, text)]
        for head, name in _SECTION_HEADS:
            new = []
            for sec, piece in pieces:
                if head in piece:
                    before, _, after = piece.partition(head)
                    if before.strip():
                        new.append((sec, before))
                    new.append((name, after))
                    current = name
                else:
                    new.append((sec, piece))
            pieces = new
        for sec, piece in pieces:
            if len(piece.split()) >= 20:
                sections.append(Section(source_id, sec, piece.strip(), page=page_no))
    report.sections = len(sections)
    report.words = sum(len(s.text.split()) for s in sections)
    if counts.get("ligature_unresolved"):
        report.issues.append(f"{counts['ligature_unresolved']} '?' tokens left unresolved")
    return sections, report


# ---------------------------------------------------------------------------
# Local markdown (synthetic restricted notes)
# ---------------------------------------------------------------------------
def parse_markdown(source_id: str, path: Path) -> tuple[list[Section], ParseReport]:
    sections, current, buf = [], "Overview", []
    for line in path.read_text(encoding="utf-8").splitlines():
        m = re.match(r"^#{1,3}\s+(.*)", line)
        if m:
            if buf:
                sections.append(Section(source_id, current, " ".join(" ".join(buf).split())))
            current, buf = m.group(1).strip(), []
        elif line.strip():
            buf.append(line.strip().lstrip("-*0123456789. ").strip() if re.match(r"^\s*([-*]|\d+\.)\s", line) else line.strip())
    if buf:
        sections.append(Section(source_id, current, " ".join(" ".join(buf).split())))
    report = ParseReport(source_id, len(sections), sum(len(s.text.split()) for s in sections))
    return sections, report


def text_for_html_paragraphs(text: str) -> str:
    return text
