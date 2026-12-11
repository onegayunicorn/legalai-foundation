import json
import os
from pathlib import Path

_DEFAULT = Path(__file__).resolve().parents[2] / "data" / "referrals.json"


def load(path: str = None) -> list:
    with open(path or os.environ.get("JUSTICEOS_REFERRALS", _DEFAULT), encoding="utf-8") as fh:
        return json.load(fh)


def by_ids(ids: list, path: str = None) -> list:
    wanted = set(ids)
    return [r for r in load(path) if r["id"] in wanted]
