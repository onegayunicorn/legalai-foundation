"""Validate and redact offline Reality Engine statement events.

This module is an integration boundary, not a legal reasoning engine. It accepts
only the documented structured statement fields and emits a safe intake signal.
The fields describe user language/intention; they do not establish eligibility,
deadlines, legal strategy, or an attorney-client relationship.
"""
from collections.abc import Mapping
from typing import Any

VALID_MODES = {"DECLARE", "REFRAME", "COMMIT"}
VALID_F_LAYERS = {"F0", "F1", "F2", "F3"}
REQUIRED_FIELDS = {
    "id",
    "mode",
    "subject",
    "predicate",
    "object",
    "compiled",
    "fLayer",
    "truthScore",
    "coherenceScore",
}
MAX_TEXT_LENGTH = 2_000
DISCLAIMER = (
    "This signal records user language and stated intention only. It is not a legal "
    "conclusion, eligibility decision, deadline calculation, legal strategy, or "
    "attorney-client communication."
)


class InvalidStatementEvent(ValueError):
    """Raised when an incoming event does not match the integration contract."""


def _text(value: Any, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise InvalidStatementEvent(f"{field} must be a non-empty string")
    value = value.strip()
    if len(value) > MAX_TEXT_LENGTH:
        raise InvalidStatementEvent(f"{field} exceeds {MAX_TEXT_LENGTH} characters")
    return value


def _score(value: Any, field: str) -> int:
    # bool is an int subclass, but is not a valid score here.
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= 99:
        raise InvalidStatementEvent(f"{field} must be an integer from 0 to 99")
    return value


def _payload(event: Mapping[str, Any]) -> Mapping[str, Any]:
    if event.get("type") == "reality.statement.compiled":
        payload = event.get("payload")
        if not isinstance(payload, Mapping):
            raise InvalidStatementEvent("event payload must be an object")
        return payload
    return event


def validate_statement_event(event: Mapping[str, Any]) -> dict[str, Any]:
    """Return a redacted, JSON-serialisable statement contract.

    Unknown fields, including ``raw`` and storage metadata, are deliberately not
    copied into the result. The accepted input may be an event envelope or the
    structured payload itself.
    """
    if not isinstance(event, Mapping):
        raise InvalidStatementEvent("statement event must be an object")
    payload = _payload(event)
    missing = REQUIRED_FIELDS - payload.keys()
    if missing:
        raise InvalidStatementEvent(f"missing fields: {', '.join(sorted(missing))}")

    mode = payload["mode"]
    if mode not in VALID_MODES:
        raise InvalidStatementEvent("mode must be DECLARE, REFRAME, or COMMIT")
    f_layer = payload["fLayer"]
    if f_layer not in VALID_F_LAYERS:
        raise InvalidStatementEvent("fLayer must be F0, F1, F2, or F3")

    return {
        "id": _text(payload["id"], "id"),
        "mode": mode,
        "subject": _text(payload["subject"], "subject"),
        "predicate": _text(payload["predicate"], "predicate"),
        "object": _text(payload["object"], "object"),
        "compiled": _text(payload["compiled"], "compiled"),
        "fLayer": f_layer,
        "truthScore": _score(payload["truthScore"], "truthScore"),
        "coherenceScore": _score(payload["coherenceScore"], "coherenceScore"),
    }


def to_intake_signal(event: Mapping[str, Any]) -> dict[str, Any]:
    """Convert a valid event into a safe host-facing legal-aid intake signal."""
    statement = validate_statement_event(event)
    return {
        "signal_type": "user_stated_intention",
        "source": "reality_engine_offline",
        "statement": statement,
        "disclaimer": DISCLAIMER,
        "requires_human_review": statement["fLayer"] in {"F2", "F3"},
    }
