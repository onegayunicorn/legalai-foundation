"""Where an LLM plugs in. The model is untrusted: its output must pass the citation gate."""
from typing import Protocol
from .citations import verify_text, gate


class Explainer(Protocol):
    def __call__(self, question: str, provisions: list) -> str: ...


def guarded_explain(conn, explainer: Explainer, question: str, provisions: list, **kw) -> dict:
    """Run the model, then check every citation in its output. Withhold the text if any check fails."""
    draft = explainer(question, provisions)
    results = verify_text(conn, draft, **kw)
    if gate(results):
        return {"released": True, "answer": draft, "checks": results}
    return {"released": False, "answer": None, "checks": results,
            "reason": "citation check failed or no verifiable citation present; answer withheld"}
