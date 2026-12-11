"""Keyword triage that runs BEFORE any retrieval or generation.

Limits: this is a crude heuristic. It will miss things (false negatives) and over-trigger. It is a
floor, not a clinical or legal risk assessment. Review patterns with domain experts before release.
"""
import re
from dataclasses import dataclass, field

EMERGENCY = [r"\bsuicid", r"\bkill (myself|me)\b", r"\bend (my|my own) life\b", r"\bwant to die\b",
             r"\bimmediate(ly)? danger\b", r"\b(has|have|with) a (gun|knife|weapon)\b",
             r"\b(going|gonna) to (kill|hurt) (me|us|him|her|them)\b"]
URGENT = [r"\bdomestic violence\b", r"\bfamily violence\b", r"\babus(e|ed|ive)\b", r"\bviolent\b",
          r"\bthreaten(ed|s|ing)?\b", r"\bprotection order\b", r"\bdv order\b", r"\bchild safety\b",
          r"\barrest(ed)?\b", r"\bcharged with\b", r"\bevict(ed|ion)\b", r"\bcourt (is )?(today|tomorrow)\b",
          r"\bbailiff\b", r"\bdeadline\b"]


@dataclass
class Triage:
    level: str                       # 'emergency' | 'urgent' | 'standard'
    reasons: list = field(default_factory=list)
    message: str = ""
    referral_ids: list = field(default_factory=list)


def triage(text: str) -> Triage:
    t = text.lower()
    hits = [p for p in EMERGENCY if re.search(p, t)]
    if hits:
        return Triage("emergency", hits,
                      "If you or anyone else is in immediate danger, call 000 now. "
                      "If you are thinking about suicide, you can call Lifeline on 13 11 14.",
                      ["emergency-000", "lifeline"])
    hits = [p for p in URGENT if re.search(p, t)]
    if hits:
        ids = ["laq-info-line"]
        if re.search(r"violen|abus|threat|protection order|dv order", t):
            ids = ["dvconnect-womensline", "1800respect"] + ids
        return Triage("urgent", hits,
                      "This sounds time-sensitive or high-risk. Speak to a legal service or support line "
                      "as well as using this tool.", ids)
    return Triage("standard")
