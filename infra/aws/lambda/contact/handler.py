"""Contact form handler behind a Lambda function URL.

GET  any path  answers the latency test with the region and whether this was a cold start.
POST /         validates a message, checks the visit pass, applies a per-network rate limit,
               stores the message in DynamoDB and emails it through SNS.

The visit pass is issued by the Cloudflare Worker after one Turnstile check per visit, and signed with a key
derived from the Turnstile secret, so this function checks it without calling Cloudflare.

Only the standard library and boto3 are used, and boto3 ships with the Lambda Python runtime,
so the function deploys without a build step.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from typing import Any
from zoneinfo import ZoneInfo

LIMITS = {"name": 100, "email": 254, "message": 4000}
EMAIL_PATTERN = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PASS_KEY_LABEL = b"portfolio-visit-pass-v1"
PASS_TTL_SECONDS = 12 * 60 * 60
LOCAL_TIME = ZoneInfo("Australia/Brisbane")

_cold = True
_clients: dict[str, Any] = {}
_secret_cache: dict[str, str] = {}


class Reject(Exception):
    """A request problem the visitor can fix, returned with a plain-English message."""

    def __init__(self, status: int, message: str, code: str | None = None) -> None:
        super().__init__(message)
        self.status = status
        self.message = message
        self.code = code


def client(name: str) -> Any:
    # Created on first use and reused while the instance stays warm. Tests put fakes in _clients.
    if name not in _clients:
        import boto3

        _clients[name] = boto3.client(name)
    return _clients[name]


def setting(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def response(status: int, body: dict[str, Any]) -> dict[str, Any]:
    # CORS headers are added by the function URL configuration, not here.
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json", "Cache-Control": "no-store"},
        "body": json.dumps(body),
    }


def log(event: str, **fields: Any) -> None:
    # One JSON line per outcome. Names, email addresses and messages are never logged.
    print(json.dumps({"event": event, **fields}))


def allowed_origins() -> set[str]:
    return {o.strip().rstrip("/") for o in setting("ALLOWED_ORIGINS").split(",") if o.strip()}


def turnstile_secret() -> str:
    name = setting("TURNSTILE_SECRET_PARAM")
    if not name:
        raise RuntimeError("TURNSTILE_SECRET_PARAM is not set")
    if name not in _secret_cache:
        result = client("ssm").get_parameter(Name=name, WithDecryption=True)
        _secret_cache[name] = result["Parameter"]["Value"]
    return _secret_cache[name]


def parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body") or ""
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8", errors="replace")
    if len(raw) > 20_000:
        raise Reject(413, "The message is too long.")
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        raise Reject(400, "The form data could not be read. Please refresh the page and try again.") from None
    if not isinstance(data, dict):
        raise Reject(400, "The form data could not be read. Please refresh the page and try again.")
    return data


def clean(data: dict[str, Any]) -> dict[str, str]:
    def text(key: str) -> str:
        value = data.get(key)
        return value.strip() if isinstance(value, str) else ""

    fields = {"name": text("name"), "email": text("email"), "message": text("message")}
    if not fields["name"]:
        raise Reject(400, "Please enter your name.")
    if not fields["email"] or not EMAIL_PATTERN.match(fields["email"]):
        raise Reject(400, "Please enter a valid email address.")
    if not fields["message"]:
        raise Reject(400, "Please enter a message.")
    for key, limit in LIMITS.items():
        if len(fields[key]) > limit:
            raise Reject(400, f"The {key} can be at most {limit:,} characters.")
    return fields


def pass_is_valid(value: Any, secret: str, now: int) -> bool:
    """Checks a visit pass: v1.<expiry>.<nonce>.<signature>, signed as in workers/edge/src/pass.ts."""
    if not isinstance(value, str) or len(value) > 200:
        return False
    parts = value.split(".")
    if len(parts) != 4 or parts[0] != "v1" or not parts[1].isdigit():
        return False
    expires_at = int(parts[1])
    if expires_at <= now or expires_at > now + PASS_TTL_SECONDS + 60:
        return False
    key = hmac.new(secret.encode(), PASS_KEY_LABEL, hashlib.sha256).digest()
    expected = hmac.new(key, ".".join(parts[:3]).encode(), hashlib.sha256).digest()
    encoded = base64.urlsafe_b64encode(expected).rstrip(b"=").decode()
    return hmac.compare_digest(encoded, parts[3])


def check_pass(value: Any, now: int) -> None:
    if not isinstance(value, str) or not value:
        raise Reject(403, "This browser has not been checked yet. Please refresh the page and try again.", "pass_required")
    if not pass_is_valid(value, turnstile_secret(), now):
        log("pass_invalid")
        raise Reject(403, "The visit check has expired. Please try again.", "pass_invalid")


def enforce_rate_limit(ip: str | None, now: int) -> None:
    """At most RATE_LIMIT_PER_HOUR messages from one network each hour. Only a hash of the address is stored."""
    if not ip:
        return
    limit = int(setting("RATE_LIMIT_PER_HOUR", "5"))
    hour = now // 3600
    key = "rate#" + hashlib.sha256(f"{ip}#{hour}".encode()).hexdigest()
    try:
        client("dynamodb").update_item(
            TableName=setting("TABLE_NAME"),
            Key={"id": {"S": key}},
            UpdateExpression="ADD hits :one SET expiresAt = :expires",
            ConditionExpression="attribute_not_exists(hits) OR hits < :limit",
            ExpressionAttributeValues={
                ":one": {"N": "1"},
                ":limit": {"N": str(limit)},
                ":expires": {"N": str((hour + 2) * 3600)},
            },
        )
    except Exception as error:  # boto3 raises ConditionalCheckFailedException for a full bucket
        if type(error).__name__ == "ConditionalCheckFailedException":
            raise Reject(429, "Too many messages have been sent from your network. Please try again in an hour.") from None
        raise


def subject_for(name: str) -> str:
    # SNS subjects must be printable ASCII on one line, at most 100 characters.
    safe = "".join(c if 32 <= ord(c) < 127 else "?" for c in name)
    return f"Portfolio message from {safe}"[:100]


def store_and_send(fields: dict[str, str], now: int) -> str:
    message_id = str(uuid.uuid4())
    created = datetime.fromtimestamp(now, tz=timezone.utc)
    retention_days = int(setting("RETENTION_DAYS", "90"))
    client("dynamodb").put_item(
        TableName=setting("TABLE_NAME"),
        Item={
            "id": {"S": f"msg#{message_id}"},
            "createdAt": {"S": created.isoformat()},
            "expiresAt": {"N": str(now + retention_days * 86400)},
            "name": {"S": fields["name"]},
            "email": {"S": fields["email"]},
            "message": {"S": fields["message"]},
        },
        ConditionExpression="attribute_not_exists(id)",
    )
    local = created.astimezone(LOCAL_TIME).strftime("%-d %b %Y, %-I:%M %p")
    client("sns").publish(
        TopicArn=setting("TOPIC_ARN"),
        Subject=subject_for(fields["name"]),
        Message=(
            f"From: {fields['name']} <{fields['email']}>\n"
            f"Sent: {local} Brisbane time\n\n"
            f"{fields['message']}\n\n"
            f"Reply by writing to {fields['email']}. Message id {message_id}, kept for {retention_days} days."
        ),
    )
    return message_id


def handle_post(event: dict[str, Any], now: int) -> dict[str, Any]:
    headers = {k.lower(): v for k, v in (event.get("headers") or {}).items()}
    origins = allowed_origins()
    if origins and headers.get("origin", "").rstrip("/") not in origins:
        raise Reject(403, "This form only accepts messages from the portfolio site.")

    data = parse_body(event)
    if isinstance(data.get("website"), str) and data["website"].strip():
        # Only bots fill in the hidden field. Pretend it worked and do nothing.
        log("honeypot")
        return response(200, {"ok": True})

    fields = clean(data)
    ip = (event.get("requestContext") or {}).get("http", {}).get("sourceIp")
    check_pass(data.get("pass"), now)
    enforce_rate_limit(ip, now)
    message_id = store_and_send(fields, now)
    log("sent", id=message_id)
    return response(200, {"ok": True, "id": message_id})


def handler(event: dict[str, Any], context: Any = None) -> dict[str, Any]:
    global _cold
    cold, _cold = _cold, False
    method = (event.get("requestContext") or {}).get("http", {}).get("method", "GET").upper()

    if method in ("GET", "HEAD"):
        return response(200, {"provider": "aws", "region": os.environ.get("AWS_REGION"), "cold": cold})
    if method != "POST":
        return response(405, {"error": "Method not allowed"})

    try:
        return handle_post(event, int(time.time()))
    except Reject as reject:
        log("rejected", status=reject.status)
        body = {"error": reject.message, **({"code": reject.code} if reject.code else {})}
        return response(reject.status, body)
    except Exception as error:  # noqa: BLE001 - the visitor gets a plain message, the log gets the detail
        log("error", kind=type(error).__name__, detail=str(error)[:300])
        return response(500, {"error": "Something went wrong on the server. Please try again later."})
