"""Queensland Legislation API connector: SKELETON ONLY.

Nothing here is verified against the live API. Before implementing:
  1. Register for access and read the current docs at https://api.legislation.qld.gov.au/
  2. Confirm authentication flow, endpoints, rate limits and licence/attribution terms.
  3. Fill in the three TODO methods, then add tests against recorded responses.

Behaviour that IS implemented: fail loudly and log a failed sync when credentials are
missing, so a zero-record corpus can never be mistaken for 'ingested, nothing to see'.
"""
import os
from .store import log_sync, now_iso

SOURCE_ID = "qld-legislation-api"


class MissingCredentials(RuntimeError):
    pass


class QldLegislationConnector:
    def __init__(self, conn):
        self.conn = conn
        self.client_id = os.environ.get("QLD_API_CLIENT_ID")
        self.client_secret = os.environ.get("QLD_API_CLIENT_SECRET")

    def _require_credentials(self):
        if not (self.client_id and self.client_secret):
            raise MissingCredentials("QLD_API_CLIENT_ID / QLD_API_CLIENT_SECRET not set")

    # TODO: implement per the official docs
    def authenticate(self): raise NotImplementedError
    def discover(self): raise NotImplementedError
    def fetch_and_normalise(self, document_ref): raise NotImplementedError

    def run(self):
        started = now_iso()
        try:
            self._require_credentials()
            self.authenticate()
            for ref in self.discover():
                self.fetch_and_normalise(ref)
        except Exception as exc:  # record every failure, then re-raise
            log_sync(self.conn, SOURCE_ID, "failed", f"{type(exc).__name__}: {exc}", started)
            raise
        log_sync(self.conn, SOURCE_ID, "success", "", started)
