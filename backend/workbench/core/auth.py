"""Sandbox demo sessions and role-based authorization.

The role is carried in an HMAC-signed token issued by the backend. The role is
never taken from the request body, a query parameter or model output. This is a
sandbox mechanism for a public demo: anyone can request any sandbox role, so it
demonstrates enforcement, not enterprise identity.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from dataclasses import dataclass
from enum import Enum


class Role(str, Enum):
    VIEWER = "viewer"
    ENGINEER = "engineer"
    ANALYST = "analyst"


class Permission(str, Enum):
    KNOWLEDGE_GENERAL = "knowledge:general"
    KNOWLEDGE_RESTRICTED = "knowledge:restricted"
    EQUIPMENT_DATA = "equipment:data"
    EXPORT = "equipment:export"


ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.VIEWER: frozenset({Permission.KNOWLEDGE_GENERAL}),
    Role.ENGINEER: frozenset({Permission.KNOWLEDGE_GENERAL, Permission.KNOWLEDGE_RESTRICTED}),
    Role.ANALYST: frozenset({Permission.KNOWLEDGE_GENERAL, Permission.EQUIPMENT_DATA, Permission.EXPORT}),
}

# Document access levels map onto permissions; retrieval filters on these before scoring.
ACCESS_LEVEL_PERMISSION = {"general": Permission.KNOWLEDGE_GENERAL, "restricted": Permission.KNOWLEDGE_RESTRICTED}


def allowed_access_levels(role: Role) -> frozenset[str]:
    perms = ROLE_PERMISSIONS[role]
    return frozenset(level for level, p in ACCESS_LEVEL_PERMISSION.items() if p in perms)


def has_permission(role: Role, perm: Permission) -> bool:
    return perm in ROLE_PERMISSIONS[role]


@dataclass(frozen=True)
class Session:
    session_id: str
    role: Role
    issued_at: int
    expires_at: int


class TokenError(Exception):
    pass


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


class TokenSigner:
    def __init__(self, secret: str | None = None, ttl_seconds: int = 7200):
        self.secret = (secret or os.environ.get("EIW_TOKEN_SECRET") or secrets.token_hex(32)).encode()
        self.ttl = ttl_seconds

    def issue(self, role: Role, now: int | None = None, session_id: str | None = None) -> tuple[str, Session]:
        now = int(time.time()) if now is None else now
        sess = Session(session_id or secrets.token_hex(12), Role(role), now, now + self.ttl)
        payload = _b64(json.dumps({"sid": sess.session_id, "role": sess.role.value, "iat": sess.issued_at,
                                   "exp": sess.expires_at}, separators=(",", ":")).encode())
        sig = _b64(hmac.new(self.secret, payload.encode(), hashlib.sha256).digest())
        return f"{payload}.{sig}", sess

    def verify(self, token: str | None, now: int | None = None) -> Session:
        if not token or token.count(".") != 1:
            raise TokenError("missing or malformed token")
        payload, sig = token.split(".")
        expected = _b64(hmac.new(self.secret, payload.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            raise TokenError("bad signature")
        try:
            data = json.loads(_unb64(payload))
            role = Role(data["role"])
        except Exception as exc:  # noqa: BLE001
            raise TokenError("bad payload") from exc
        now = int(time.time()) if now is None else now
        if now >= int(data["exp"]):
            raise TokenError("expired")
        return Session(str(data["sid"]), role, int(data["iat"]), int(data["exp"]))
