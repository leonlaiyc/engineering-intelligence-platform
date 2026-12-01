"""REST API (FastAPI).

Run locally:  uvicorn workbench.api:app --app-dir backend --port 8000
The role is read only from the signed bearer token. Request bodies reject unknown
fields, so a client cannot smuggle a ``role`` field.
"""
from __future__ import annotations

import io
import os
from functools import lru_cache
from typing import Literal

from fastapi import Depends, FastAPI, Header, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from .app import Workbench
from .core.auth import Permission, TokenError, allowed_access_levels, has_permission
from .core.config import REPO_ROOT, resolve_path
from .core.responses import Code, SUGGESTED_QUESTIONS, render
from .equipment.service import DATA_DICTIONARY, DataServiceError

app = FastAPI(title="Equipment Investigation Workbench API", version="0.1.0",
              description="Sandbox demo API. All equipment data is synthetic.")

_origins = [o for o in os.environ.get("EIW_CORS_ORIGINS", "http://localhost:8000,http://127.0.0.1:8000").split(",") if o]
app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_methods=["GET", "POST"],
                   allow_headers=["Authorization", "Content-Type"])


@lru_cache(maxsize=1)
def get_workbench() -> Workbench:
    return Workbench()


def bearer(authorization: str | None = Header(default=None)) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return None


def client_ip(request: Request) -> str:
    # Behind a managed proxy (e.g. Cloud Run) the first X-Forwarded-For hop is the client.
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "0.0.0.0")


def error(code: Code, status: int, lang: str = "en", **kw) -> JSONResponse:
    return JSONResponse(render(code, lang, **kw), status_code=status)


class SessionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["viewer", "engineer", "analyst"] = "viewer"


class AskRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(..., max_length=2000)
    output_language: Literal["auto", "en", "zh-Hant"] = "auto"


class FeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_id: str = Field(..., max_length=32)
    helpful: bool
    category: str | None = Field(default=None, max_length=40)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc):  # pydantic validation errors -> fixed template
    return error(Code.INVALID_REQUEST, 400)


@app.get("/api/health")
def health(wb: Workbench = Depends(get_workbench)):
    return {"status": "ok", "provider": wb.provider.name, "provider_is_mock": wb.provider.is_mock,
            "index_version": wb.index.manifest.get("index_version"),
            "embedding_model": wb.index.manifest.get("embedding_model"),
            "dataset": wb.settings["data"]["dataset_version"], "snapshot_date": wb.settings["data"]["snapshot_date"]}


@app.get("/api/meta")
def meta(wb: Workbench = Depends(get_workbench)):
    s = wb.settings
    return {"roles": wb.role_names(), "suggested_questions": SUGGESTED_QUESTIONS,
            "tools": wb.data.tools, "lookback_days": [s["data"]["min_lookback_days"], s["data"]["max_lookback_days"]],
            "max_input_chars": s["limits"]["max_input_chars"], "data_classification": "SYNTHETIC"}


@app.post("/api/session")
def new_session(req: SessionRequest, wb: Workbench = Depends(get_workbench)):
    return wb.new_session(req.role)


@app.post("/api/ask")
def ask(req: AskRequest, request: Request, token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    out = wb.ask(token, req.question, req.output_language, client_ip(request))
    return JSONResponse(out.body, status_code=out.http_status)


def _require(token: str | None, perm: Permission, wb: Workbench):
    try:
        sess = wb.authenticate(token)
    except TokenError:
        return None, error(Code.UNAUTHORIZED, 401)
    if not has_permission(sess.role, perm):
        return sess, error(Code.ACCESS_DENIED, 403, required_role_en="This requires the Analyst role.",
                           required_role_zh="此功能需要「分析師」角色。")
    return sess, None


@app.get("/api/equipment/package")
def equipment_package(tool_id: str = Query(..., max_length=4), days: int = Query(..., ge=-1000, le=1000),
                      token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    sess, err = _require(token, Permission.EQUIPMENT_DATA, wb)
    if err:
        return err
    try:
        pkg = wb.data.data_package(tool_id, days)
    except DataServiceError as exc:
        return error(Code(exc.code), 400, tool=tool_id[:4])
    return {"code": "PARTIAL_DATA" if pkg["data_quality"]["status"] == "PARTIAL_DATA" else "SUCCESS", "data_package": pkg}


@app.get("/api/equipment/export.csv")
def equipment_export(tool_id: str = Query(..., max_length=4), days: int = Query(..., ge=-1000, le=1000),
                     token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    sess, err = _require(token, Permission.EXPORT, wb)
    if err:
        return err
    try:
        df = wb.data.analysis_frame(tool_id, days)
    except DataServiceError as exc:
        return error(Code(exc.code), 400, tool=tool_id[:4])
    buf = io.StringIO()
    buf.write("# SYNTHETIC DATA - Equipment Investigation Workbench demo dataset; not real equipment data\n")
    df.to_csv(buf, index=False)
    name = f"synthetic_tool_{tool_id.upper()}_{days}d_chamber_day.csv"
    return Response(buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@app.get("/api/equipment/data-dictionary")
def data_dictionary(token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    sess, err = _require(token, Permission.EQUIPMENT_DATA, wb)
    if err:
        return err
    return {"columns": [{"name": n, "type": t, "unit": u, "definition": d} for n, t, u, d in DATA_DICTIONARY]}


_LOCAL_IMAGES = {"IMG-PRESSURE-LOOP": "knowledge/images/pressure_control_loop.svg",
                 "IMG-SYN-RESTRICTED-TREND": "knowledge/restricted/syn_pressure_review.svg"}


@app.get("/api/knowledge/images/{image_id}")
def knowledge_image(image_id: str, token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    try:
        sess = wb.authenticate(token)
    except TokenError:
        return error(Code.UNAUTHORIZED, 401)
    meta = wb.image_meta.get(image_id)
    # Unauthorised and non-existent images get the same 404, so existence is not revealed.
    if meta is None or meta["access_level"] not in allowed_access_levels(sess.role) or image_id not in _LOCAL_IMAGES:
        return JSONResponse({"code": "NOT_FOUND"}, status_code=404)
    return FileResponse(resolve_path(_LOCAL_IMAGES[image_id]), media_type="image/svg+xml",
                        headers={"Cache-Control": "private, no-store"})


@app.get("/api/quota")
def quota(token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    try:
        sess = wb.authenticate(token)
    except TokenError:
        return error(Code.UNAUTHORIZED, 401)
    st = wb.ledger.status(sess.session_id)
    return {"role": sess.role.value, **st}


@app.post("/api/feedback")
def feedback(req: FeedbackRequest, token: str | None = Depends(bearer), wb: Workbench = Depends(get_workbench)):
    out = wb.feedback(token, req.request_id, req.helpful, req.category)
    return JSONResponse(out.body, status_code=out.http_status)


# Static frontend (same origin for local runs). GitHub Pages serves the same files without the API.
_frontend = REPO_ROOT / "frontend"
if _frontend.exists():
    app.mount("/", StaticFiles(directory=_frontend, html=True), name="frontend")
