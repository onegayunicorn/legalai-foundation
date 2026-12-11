"""Load an instrument from a local JSON file. Useful for offline work and test fixtures.

File format:
{"instrument": {"id","jurisdiction","title"},
 "version":    {"version_date","status","source_url"},
 "provisions": [{"section","subsection","heading","text"}, ...]}
"""
import json
from .store import ingest_version, upsert_source


def load_file(conn, path: str, source_id: str = "local") -> int:
    upsert_source(conn, source_id, "Local file", licence_note="check licence of the original source")
    with open(path, encoding="utf-8") as fh:
        doc = json.load(fh)
    i, v = doc["instrument"], doc["version"]
    return ingest_version(
        conn, instrument_id=i["id"], jurisdiction=i["jurisdiction"], title=i["title"],
        source_id=source_id, version_date=v["version_date"], status=v["status"],
        source_url=v.get("source_url", ""), provisions=doc["provisions"],
    )
