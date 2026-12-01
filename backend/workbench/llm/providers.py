"""Replaceable LLM provider interface.

* ``MockProvider``: deterministic, offline, clearly labelled. It builds an
  extractive answer from the supplied evidence so the full pipeline (budget,
  citation validation, logging) can be exercised without a paid API. Its output
  says nothing about real model quality and must never be reported as such.
* ``AnthropicProvider``: Claude Messages API through the official ``anthropic``
  SDK. Only constructed when ``[llm] provider = "anthropic"`` and credentials
  are configured. Not yet validated against the live API in this repository.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Protocol


@dataclass
class LLMResult:
    text: str
    input_tokens: int
    output_tokens: int
    usage_known: bool
    model: str
    stop_reason: str | None = None
    data: dict[str, Any] | None = None   # parsed structured output, when requested
    extra: dict[str, Any] = field(default_factory=dict)


class ProviderError(Exception):
    """Raised for provider failures. ``reached_provider`` says whether a paid request may have been made."""

    def __init__(self, message: str, reached_provider: bool):
        super().__init__(message)
        self.reached_provider = reached_provider


class LLMProvider(Protocol):
    name: str
    model: str
    is_mock: bool

    def generate(self, system: str, user: str, max_tokens: int) -> LLMResult: ...

    def extract_json(self, system: str, user: str, schema: dict, max_tokens: int) -> LLMResult: ...


def estimate_tokens(text: str) -> int:
    """Conservative token estimate (used for budget reservation before a call).

    CJK characters are counted as one token each; other text at ~3.5 chars/token,
    rounded up, plus a fixed overhead for message framing.
    """
    cjk = len(re.findall(r"[　-鿿豈-﫿]", text))
    other = len(text) - cjk
    return cjk + int(other / 3.5) + 1 + 20


_SENT_SPLIT = re.compile(r"(?<=[.!?。！？])\s+")


class MockProvider:
    """Offline provider. Answers are extractive and marked as mock output."""

    name = "mock"
    is_mock = True

    def __init__(self, model: str = "mock-extractive-v1"):
        self.model = model

    def generate(self, system: str, user: str, max_tokens: int) -> LLMResult:
        # The user prompt contains evidence blocks "[E1] ...". Pick the first
        # one or two sentences of the top evidence blocks and cite them.
        blocks = re.findall(r"^\[(E\d+)\][^\n]*\n(.*?)(?=^\[E\d+\]|\Z)", user, flags=re.S | re.M)
        if not blocks:
            text = "INSUFFICIENT_EVIDENCE"
        else:
            parts = []
            for eid, body in blocks[:3]:
                sents = [s.strip() for s in _SENT_SPLIT.split(" ".join(body.split())) if len(s.strip()) > 30]
                if sents:
                    parts.append(f"{sents[0]} [{eid}]")
            text = " ".join(parts) if parts else "INSUFFICIENT_EVIDENCE"
        words = text.split()
        if len(words) > max_tokens:
            text = " ".join(words[:max_tokens])
        return LLMResult(text=text, input_tokens=estimate_tokens(system + user), output_tokens=estimate_tokens(text),
                         usage_known=True, model=self.model, stop_reason="end_turn")

    def extract_json(self, system: str, user: str, schema: dict, max_tokens: int) -> LLMResult:
        # The mock never invents parameters: deterministic rules already ran.
        return LLMResult(text="{}", input_tokens=estimate_tokens(system + user), output_tokens=1, usage_known=True,
                         model=self.model, data={}, stop_reason="end_turn")


class AnthropicProvider:
    """Claude Messages API via the official SDK (``pip install anthropic``)."""

    name = "anthropic"
    is_mock = False

    def __init__(self, model: str, timeout_seconds: float = 30.0, max_retries: int = 1, effort: str = "low"):
        import anthropic  # imported lazily so the mock path has no SDK dependency

        self._anthropic = anthropic
        # Credentials resolve from the environment (ANTHROPIC_API_KEY etc.); never hard-coded.
        self.client = anthropic.Anthropic(timeout=timeout_seconds, max_retries=max_retries)
        self.model = model
        self.effort = effort

    def _call(self, **kwargs) -> Any:
        a = self._anthropic
        try:
            return self.client.messages.create(model=self.model, output_config={**kwargs.pop("output_config", {}),
                                                                               "effort": self.effort}, **kwargs)
        except a.APIConnectionError as exc:   # includes timeouts: the request may have been processed
            raise ProviderError(f"connection error: {exc}", reached_provider=True) from exc
        except a.RateLimitError as exc:
            raise ProviderError("provider rate limited", reached_provider=False) from exc
        except a.BadRequestError as exc:
            raise ProviderError(f"bad request: {exc.message}", reached_provider=False) from exc
        except a.APIStatusError as exc:
            raise ProviderError(f"provider error {exc.status_code}", reached_provider=exc.status_code >= 500) from exc

    @staticmethod
    def _text(resp) -> str:
        return "".join(b.text for b in resp.content if b.type == "text")

    def generate(self, system: str, user: str, max_tokens: int) -> LLMResult:
        resp = self._call(max_tokens=max_tokens, system=system, messages=[{"role": "user", "content": user}])
        text = self._text(resp) if resp.stop_reason != "refusal" else ""
        return LLMResult(text=text, input_tokens=resp.usage.input_tokens, output_tokens=resp.usage.output_tokens,
                         usage_known=True, model=resp.model, stop_reason=resp.stop_reason)

    def extract_json(self, system: str, user: str, schema: dict, max_tokens: int) -> LLMResult:
        resp = self._call(max_tokens=max_tokens, system=system, messages=[{"role": "user", "content": user}],
                          output_config={"format": {"type": "json_schema", "schema": schema}})
        text = self._text(resp)
        try:
            data = json.loads(text) if text else {}
        except json.JSONDecodeError:
            data = None
        return LLMResult(text=text, input_tokens=resp.usage.input_tokens, output_tokens=resp.usage.output_tokens,
                         usage_known=True, model=resp.model, stop_reason=resp.stop_reason, data=data)


def build_provider(settings: dict) -> LLMProvider:
    cfg = settings["llm"]
    if cfg["provider"] == "anthropic":
        return AnthropicProvider(cfg["model"], cfg["timeout_seconds"], cfg["max_retries"], cfg.get("effort", "low"))
    return MockProvider()


def cost_usd(input_tokens: int, output_tokens: int, settings: dict) -> float:
    cfg = settings["llm"]
    return input_tokens * cfg["input_usd_per_mtok"] / 1e6 + output_tokens * cfg["output_usd_per_mtok"] / 1e6
