"""Test helpers: a fake HTTP client and fixture loading. No test touches the network."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import datetime
from pathlib import Path

FIXTURES = Path(__file__).parent / "fixtures"
REPO_ROOT = Path(__file__).resolve().parents[2]
NOW = datetime(2026, 11, 30, 6, 0, 0)


def fixture_text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def fixture_json(name: str) -> dict:
    return json.loads(fixture_text(name))


class FakeResponse:
    def __init__(self, status_code: int = 200, text: str = "", payload=None, headers: dict | None = None):
        self.status_code = status_code
        self._payload = payload
        self.text = text if payload is None else json.dumps(payload)
        self.headers = headers or {}

    def json(self):
        if self._payload is not None:
            return self._payload
        return json.loads(self.text)


class FakeClient:
    """Stands in for http.Client: answers each GET with `handler(url, params)` and records calls."""

    def __init__(self, handler: Callable[[str, dict], FakeResponse], secrets: tuple[str, ...] = ()):
        self.handler = handler
        self.secrets = secrets
        self.calls: list[tuple[str, dict]] = []

    def get(self, url: str, params: dict | None = None) -> FakeResponse:
        params = dict(params or {})
        self.calls.append((url, params))
        return self.handler(url, params)

    def redact(self, text: str) -> str:
        for secret in self.secrets:
            text = text.replace(secret, "***")
        return text
