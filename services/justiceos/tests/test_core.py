import os, sys, unittest
from datetime import datetime, timezone, timedelta
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from justiceos.db import connect
from justiceos.ingest import store
from justiceos.ingest.local_loader import load_file
from justiceos.ingest.qld_api import QldLegislationConnector, MissingCredentials
from justiceos import retrieval
from justiceos.citations import Status, extract, verify_text, gate
from justiceos.explain import guarded_explain
from justiceos.safety import triage

FIX = os.path.join(os.path.dirname(__file__), "fixtures", "example_act.json")


def fresh(verified=True):
    conn = connect()
    vid = load_file(conn, FIX)
    if verified:
        store.mark_verified(conn, vid)
    return conn, vid


def status_of(conn, text, **kw):
    return [r.status for r in verify_text(conn, text, **kw)]


class CitationTests(unittest.TestCase):
    def test_confirmed(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "See Example Act 2000 (Qld) s 12(1)."), [Status.CONFIRMED])

    def test_unverified_currency_is_stale_not_confirmed(self):
        conn, _ = fresh(verified=False)
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 12(1)"), [Status.STALE])

    def test_old_verification_is_stale(self):
        conn, vid = fresh(verified=False)
        store.mark_verified(conn, vid, (datetime.now(timezone.utc) - timedelta(days=90)).isoformat())
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 12(1)"), [Status.STALE])

    def test_invented_act(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "Imaginary Rights Act 1999 (Qld) s 4"), [Status.INSTRUMENT_NOT_FOUND])

    def test_invented_section_and_subsection(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 99"), [Status.PROVISION_NOT_FOUND])
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 12(9)"), [Status.PROVISION_NOT_FOUND])

    def test_subsection_cannot_be_checked_against_whole_section_row(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 1(2)"), [Status.SUBSECTION_UNCHECKED])

    def test_reverse_form_and_leading_words(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "section 12(2) of the Example Act 2000 (Qld)"), [Status.CONFIRMED])
        self.assertEqual(status_of(conn, "Under the Example Act 2000 (Qld) s 12(1)"), [Status.CONFIRMED])

    def test_wrong_jurisdiction(self):
        conn, _ = fresh()
        self.assertEqual(status_of(conn, "Example Act 2000 (NSW) s 12(1)"), [Status.INSTRUMENT_NOT_FOUND])

    def test_case_citation_never_passes(self):
        conn, _ = fresh()
        res = verify_text(conn, "Smith v Jones [2020] QCA 5 applies.")
        self.assertEqual([r.status for r in res], [Status.UNSUPPORTED_TYPE])
        self.assertFalse(gate(res))

    def test_gate_requires_a_citation(self):
        self.assertFalse(gate([]))

    def test_historical_only(self):
        conn, vid = fresh()
        store.ingest_version(conn, instrument_id="test-example-act-2000", jurisdiction="AU-QLD",
                             title="Example Act 2000", source_id="local", version_date="2025-01-01",
                             status="current", source_url="x",
                             provisions=[{"section": "1", "text": "new text"}])
        self.assertEqual(status_of(conn, "Example Act 2000 (Qld) s 12(1)"), [Status.HISTORICAL_ONLY])


class IngestTests(unittest.TestCase):
    def test_zero_provisions_rejected(self):
        conn = connect()
        with self.assertRaises(ValueError):
            store.ingest_version(conn, instrument_id="a", jurisdiction="AU-QLD", title="A Act 2000",
                                 source_id="s", version_date="2024-01-01", status="current",
                                 source_url="", provisions=[])

    def test_same_date_different_content_rejected(self):
        conn, _ = fresh()
        with self.assertRaises(ValueError):
            store.ingest_version(conn, instrument_id="test-example-act-2000", jurisdiction="AU-QLD",
                                 title="Example Act 2000", source_id="local", version_date="2024-01-01",
                                 status="current", source_url="", provisions=[{"section": "1", "text": "changed"}])

    def test_reingest_same_content_is_idempotent(self):
        conn, vid = fresh()
        self.assertEqual(load_file(conn, FIX), vid)

    def test_new_current_demotes_old(self):
        conn, vid = fresh()
        store.ingest_version(conn, instrument_id="test-example-act-2000", jurisdiction="AU-QLD",
                             title="Example Act 2000", source_id="local", version_date="2025-01-01",
                             status="current", source_url="x", provisions=[{"section": "1", "text": "t"}])
        old = conn.execute("SELECT status FROM instrument_versions WHERE id=?", (vid,)).fetchone()[0]
        self.assertEqual(old, "historical")

    def test_missing_credentials_logs_failed_sync(self):
        conn = connect()
        os.environ.pop("QLD_API_CLIENT_ID", None); os.environ.pop("QLD_API_CLIENT_SECRET", None)
        with self.assertRaises(MissingCredentials):
            QldLegislationConnector(conn).run()
        row = conn.execute("SELECT outcome FROM source_sync_runs").fetchone()
        self.assertEqual(row["outcome"], "failed")


class RetrievalTests(unittest.TestCase):
    def test_fts_and_exact(self):
        conn, _ = fresh()
        hits = retrieval.search(conn, "roof repair", "AU-QLD")
        self.assertTrue(hits and hits[0]["section"] == "12")
        self.assertIsNotNone(retrieval.get_provision(conn, "AU-QLD", "Example Act 2000", "12", "(1)"))
        self.assertEqual(retrieval.search(conn, "roof", "AU-NSW"), [])
        self.assertEqual(retrieval.search(conn, "!!!"), [])


class GuardTests(unittest.TestCase):
    def test_guarded_explain(self):
        conn, _ = fresh()
        good = lambda q, p: "The lessor must keep premises in repair (Example Act 2000 (Qld) s 12(1))."
        bad = lambda q, p: "See Imaginary Rights Act 1999 (Qld) s 4."
        none = lambda q, p: "You will probably win."
        self.assertTrue(guarded_explain(conn, good, "q", [])["released"])
        self.assertFalse(guarded_explain(conn, bad, "q", [])["released"])
        self.assertFalse(guarded_explain(conn, none, "q", [])["released"])


class SafetyTests(unittest.TestCase):
    def test_levels(self):
        self.assertEqual(triage("my landlord won't fix the roof").level, "standard")
        self.assertEqual(triage("I am being threatened and need a protection order").level, "urgent")
        self.assertEqual(triage("he has a knife and I'm in immediate danger").level, "emergency")
        self.assertIn("000", triage("I want to die").message)


if __name__ == "__main__":
    unittest.main()
