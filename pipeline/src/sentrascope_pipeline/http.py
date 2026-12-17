"""HTTP client with retries, polite pacing and secret redaction."""

from __future__ import annotations

import logging
import time
from typing import Any

import requests

log = logging.getLogger(__name__)

USER_AGENT = "SentraScope-pipeline/0.1 (+https://github.com/smitkohale/Sentrascope)"


class FetchError(RuntimeError):
    """A request failed after retries. The message never contains API keys."""


class Client:
    """Wraps requests.Session.

    - Waits at least `min_interval` seconds between requests (API rate limits).
    - Retries network errors, HTTP 429 and 5xx with backoff, honouring Retry-After
      or OpenAQ's x-ratelimit-reset header.
    - Returns other responses (including 4xx) to the caller to interpret.
    - Removes secrets from every error message, because FIRMS puts its key in the URL
      and requests' own exception messages include the URL.
    """

    def __init__(
        self,
        *,
        min_interval: float = 0.0,
        secrets: tuple[str | None, ...] = (),
        headers: dict[str, str] | None = None,
        timeout: float = 90.0,
        max_retries: int = 4,
        sleep=time.sleep,
    ) -> None:
        self.session = requests.Session()
        self.session.headers["User-Agent"] = USER_AGENT
        if headers:
            self.session.headers.update(headers)
        self.min_interval = min_interval
        self.secrets = tuple(s for s in secrets if s)
        self.timeout = timeout
        self.max_retries = max_retries
        self._sleep = sleep
        self._last_request = 0.0

    def redact(self, text: str) -> str:
        for secret in self.secrets:
            text = text.replace(secret, "***")
        return text

    def get(self, url: str, params: dict[str, Any] | None = None) -> requests.Response:
        for attempt in range(self.max_retries + 1):
            wait = self.min_interval - (time.monotonic() - self._last_request)
            if wait > 0:
                self._sleep(wait)
            self._last_request = time.monotonic()

            retry_after: float | None = None
            try:
                response = self.session.get(url, params=params, timeout=self.timeout)
            except requests.RequestException as exc:
                problem = f"network error ({type(exc).__name__})"
            else:
                if response.status_code != 429 and response.status_code < 500:
                    return response
                problem = f"HTTP {response.status_code}"
                retry_after = _retry_after_seconds(response)

            if attempt == self.max_retries:
                raise FetchError(self.redact(f"{problem} after {attempt + 1} attempts"))
            delay = retry_after if retry_after is not None else min(2 ** (attempt + 1), 60)
            log.warning("request failed (%s); retrying in %.0fs", self.redact(problem), delay)
            self._sleep(delay)
        raise AssertionError("unreachable")


def _retry_after_seconds(response: requests.Response) -> float | None:
    for header in ("Retry-After", "x-ratelimit-reset"):
        value = response.headers.get(header)
        if value is None:
            continue
        try:
            return max(0.0, min(float(value), 300.0))
        except ValueError:
            continue
    return None
