import pytest
import requests

from sentrascope_pipeline.http import Client, FetchError
from tests.helpers import FakeResponse

SECRET = "abc123secretkey"


def make_client(responses, **kwargs):
    """A real Client whose session returns `responses` in order (an exception is raised)."""
    sleeps: list[float] = []
    client = Client(secrets=(SECRET,), sleep=sleeps.append, **kwargs)
    queue = list(responses)

    def fake_get(url, params=None, timeout=None):
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    client.session.get = fake_get
    return client, sleeps


def test_returns_client_errors_without_retrying():
    client, sleeps = make_client([FakeResponse(404, "not found")])
    assert client.get("https://example.test").status_code == 404
    assert sleeps == []


def test_retries_rate_limits_using_the_server_hint():
    client, sleeps = make_client(
        [
            FakeResponse(429, headers={"x-ratelimit-reset": "7"}),
            FakeResponse(503),
            FakeResponse(200, "ok"),
        ]
    )
    assert client.get("https://example.test").text == "ok"
    assert sleeps == [7.0, 4.0]  # server hint, then exponential backoff for the 503


def test_caps_absurd_retry_after_values():
    client, sleeps = make_client([FakeResponse(429, headers={"Retry-After": "86400"}), FakeResponse(200)])
    client.get("https://example.test")
    assert sleeps == [300.0]


def test_gives_up_with_a_message_that_never_contains_the_key():
    error = requests.ConnectionError(f"Max retries exceeded with url: /api/area/csv/{SECRET}/VIIRS")
    client, _ = make_client([error, error, error], max_retries=2)
    with pytest.raises(FetchError) as excinfo:
        client.get(f"https://firms.example.test/api/{SECRET}/x")
    assert SECRET not in str(excinfo.value)
    assert "3 attempts" in str(excinfo.value)


def test_redact_removes_every_secret():
    client = Client(secrets=("k1", None, "k2"))
    assert client.redact("a k1 b k2 c") == "a *** b *** c"
