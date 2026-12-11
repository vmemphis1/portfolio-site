"""Tests for the contact handler. AWS clients are replaced with fakes."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contact"))
import handler  # noqa: E402

ORIGIN = "https://portfolio.example"


class ConditionalCheckFailedException(Exception):
    pass


class FakeDynamo:
    def __init__(self, limit_reached=False):
        self.items = []
        self.updates = []
        self.limit_reached = limit_reached

    def put_item(self, **kwargs):
        self.items.append(kwargs)

    def update_item(self, **kwargs):
        if self.limit_reached:
            raise ConditionalCheckFailedException("The conditional request failed")
        self.updates.append(kwargs)


class FakeSns:
    def __init__(self, fail=False):
        self.published = []
        self.fail = fail

    def publish(self, **kwargs):
        if self.fail:
            raise RuntimeError("SNS is down")
        self.published.append(kwargs)


class FakeSsm:
    def __init__(self):
        self.calls = 0

    def get_parameter(self, **kwargs):
        self.calls += 1
        return {"Parameter": {"Value": "turnstile-secret"}}


@pytest.fixture
def aws(monkeypatch):
    monkeypatch.setenv("TABLE_NAME", "messages")
    monkeypatch.setenv("TOPIC_ARN", "arn:aws:sns:ap-southeast-2:123456789012:contact")
    monkeypatch.setenv("ALLOWED_ORIGINS", f"{ORIGIN}, http://localhost:3000")
    monkeypatch.setenv("TURNSTILE_SECRET_PARAM", "/portfolio/turnstile-secret")
    monkeypatch.setenv("AWS_REGION", "ap-southeast-2")
    fakes = {"dynamodb": FakeDynamo(), "sns": FakeSns(), "ssm": FakeSsm()}
    monkeypatch.setattr(handler, "_clients", fakes)
    monkeypatch.setattr(handler, "_secret_cache", {})
    return fakes


def post(body, origin=ORIGIN, ip="203.0.113.7"):
    return handler.handler(
        {
            "headers": {"Origin": origin, "content-type": "application/json"},
            "requestContext": {"http": {"method": "POST", "sourceIp": ip}},
            "body": json.dumps(body),
            "isBase64Encoded": False,
        }
    )


def make_pass(secret="turnstile-secret", expires_at=None):
    import base64
    import hashlib
    import hmac
    import time

    payload = f"v1.{expires_at or int(time.time()) + 3600}.nonce"
    key = hmac.new(secret.encode(), b"portfolio-visit-pass-v1", hashlib.sha256).digest()
    sig = base64.urlsafe_b64encode(hmac.new(key, payload.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    return f"{payload}.{sig}"


def valid(**overrides):
    return {"name": "Alex Example", "email": "alex@example.com", "message": "Hello there", "website": "", "pass": make_pass(), **overrides}


def error_of(result):
    return json.loads(result["body"])["error"]


def test_get_reports_region_and_cold_start(aws, monkeypatch):
    monkeypatch.setattr(handler, "_cold", True)
    first = json.loads(handler.handler({"requestContext": {"http": {"method": "GET"}}})["body"])
    second = json.loads(handler.handler({"requestContext": {"http": {"method": "GET"}}})["body"])
    assert first == {"provider": "aws", "region": "ap-southeast-2", "cold": True}
    assert second["cold"] is False


def test_valid_message_is_stored_and_emailed(aws):
    result = post(valid())
    assert result["statusCode"] == 200
    assert json.loads(result["body"])["ok"] is True

    item = aws["dynamodb"].items[0]["Item"]
    assert item["email"] == {"S": "alex@example.com"}
    assert int(item["expiresAt"]["N"]) - int(aws["dynamodb"].updates[0]["ExpressionAttributeValues"][":expires"]["N"]) > 80 * 86400

    sent = aws["sns"].published[0]
    assert sent["Subject"] == "Portfolio message from Alex Example"
    assert "Hello there" in sent["Message"]
    assert "alex@example.com" in sent["Message"]


def test_rate_limit_key_does_not_contain_the_address(aws):
    post(valid())
    key = aws["dynamodb"].updates[0]["Key"]["id"]["S"]
    assert key.startswith("rate#")
    assert "203.0.113.7" not in key


def test_other_origins_are_refused(aws):
    result = post(valid(), origin="https://elsewhere.example")
    assert result["statusCode"] == 403
    assert aws["dynamodb"].items == []


def test_honeypot_pretends_success_and_does_nothing(aws):
    result = post(valid(website="https://spam.example"))
    assert result["statusCode"] == 200
    assert aws["dynamodb"].items == [] and aws["sns"].published == []


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        ({"name": "  "}, "Please enter your name."),
        ({"email": "not-an-email"}, "Please enter a valid email address."),
        ({"message": ""}, "Please enter a message."),
        ({"message": "x" * 4001}, "The message can be at most 4,000 characters."),
        ({"name": 42}, "Please enter your name."),
    ],
)
def test_invalid_fields_get_plain_messages(aws, overrides, expected):
    result = post(valid(**overrides))
    assert result["statusCode"] == 400
    assert error_of(result) == expected


def test_unreadable_body_is_refused(aws):
    event = {"headers": {"origin": ORIGIN}, "requestContext": {"http": {"method": "POST"}}, "body": "{not json"}
    assert handler.handler(event)["statusCode"] == 400


# The same vector is checked in workers/edge/test/worker.test.ts, so both sides agree on the format.
VECTOR = "v1.1800043200.AAAAAAAAAAAAAAAA.838qDWweiRSlaJpzmjKp972mpEfxWGOrfpubXEMMheg"


def test_pass_matches_the_worker_vector():
    assert handler.pass_is_valid(VECTOR, "test-secret", 1_800_000_000)
    assert not handler.pass_is_valid(VECTOR, "other-secret", 1_800_000_000)
    assert not handler.pass_is_valid(VECTOR, "test-secret", 1_800_043_200)
    assert not handler.pass_is_valid(VECTOR.replace("1800043200", "1800043201"), "test-secret", 1_800_000_000)
    assert not handler.pass_is_valid("v1.abc", "test-secret", 1_800_000_000)


def test_invalid_pass_stops_everything(aws):
    result = post(valid(**{"pass": "v1.9999999999.x.y"}))
    assert result["statusCode"] == 403
    assert json.loads(result["body"])["code"] == "pass_invalid"
    assert aws["dynamodb"].updates == [] and aws["dynamodb"].items == []


def test_missing_pass_is_refused(aws):
    result = post(valid(**{"pass": ""}))
    assert result["statusCode"] == 403
    assert json.loads(result["body"])["code"] == "pass_required"


def test_rate_limit(aws):
    aws["dynamodb"].limit_reached = True
    result = post(valid())
    assert result["statusCode"] == 429
    assert aws["dynamodb"].items == []


def test_server_errors_get_a_plain_message(aws, capsys):
    aws["sns"].fail = True
    result = post(valid())
    assert result["statusCode"] == 500
    assert error_of(result) == "Something went wrong on the server. Please try again later."
    logged = capsys.readouterr().out
    assert "alex@example.com" not in logged and "Hello there" not in logged


def test_subject_is_ascii_and_short():
    subject = handler.subject_for("Zoë " + "x" * 200)
    assert subject.startswith("Portfolio message from Zo? ")
    assert len(subject) == 100
    assert all(32 <= ord(c) < 127 for c in subject)


def test_secret_is_read_once_per_instance(aws):
    assert handler.turnstile_secret() == "turnstile-secret"
    assert handler.turnstile_secret() == "turnstile-secret"
    assert aws["ssm"].calls == 1
