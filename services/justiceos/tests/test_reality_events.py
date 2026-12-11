import unittest

from justiceos.reality_events import (
    DISCLAIMER,
    InvalidStatementEvent,
    to_intake_signal,
    validate_statement_event,
)


VALID = {
    "id": "legal-aid-1",
    "mode": "COMMIT",
    "subject": "self",
    "predicate": "gather",
    "object": "lease notice",
    "compiled": "[COMMIT] SELF :: gather → lease notice",
    "fLayer": "F2",
    "truthScore": 84,
    "coherenceScore": 84,
}


class RealityEventTests(unittest.TestCase):
    def test_accepts_structured_payload(self):
        result = validate_statement_event({**VALID, "raw": "private source text"})
        self.assertEqual(result["predicate"], "gather")
        self.assertNotIn("raw", result)

    def test_accepts_event_envelope(self):
        result = validate_statement_event({"type": "reality.statement.compiled", "payload": VALID})
        self.assertEqual(result["id"], "legal-aid-1")

    def test_redacts_storage_and_unknown_fields(self):
        result = to_intake_signal({**VALID, "raw": "secret", "createdAt": "device-only"})
        self.assertEqual(result["signal_type"], "user_stated_intention")
        self.assertNotIn("raw", result["statement"])
        self.assertIn(DISCLAIMER, result["disclaimer"])
        self.assertTrue(result["requires_human_review"])

    def test_rejects_invalid_mode_and_scores(self):
        for field, value in (("mode", "ADVISE"), ("truthScore", 100), ("coherenceScore", True)):
            with self.subTest(field=field):
                with self.assertRaises(InvalidStatementEvent):
                    validate_statement_event({**VALID, field: value})

    def test_requires_all_contract_fields(self):
        incomplete = dict(VALID)
        del incomplete["predicate"]
        with self.assertRaisesRegex(InvalidStatementEvent, "missing fields"):
            validate_statement_event(incomplete)

    def test_f0_signal_does_not_force_human_review(self):
        result = to_intake_signal({**VALID, "fLayer": "F0"})
        self.assertFalse(result["requires_human_review"])


if __name__ == "__main__":
    unittest.main()
