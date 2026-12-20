from types import SimpleNamespace

from kavach import enrichment


class _Resp:
    def raise_for_status(self):
        return None

    def json(self):
        return {"results": [
            {"title": "Digital arrest scam advisory", "url": "https://example.org/advisory",
             "highlights": ["Scammers impersonate CBI and police on video calls."]},
            {"title": "bad url", "url": "javascript:alert(1)", "highlights": ["x"]},
        ]}


def test_enrichment_without_key_is_unavailable(monkeypatch):
    monkeypatch.setattr(enrichment, "settings", SimpleNamespace(exa_api_key="", offline=False, exa_timeout_s=0.5))
    out = enrichment.lookup({"payee_name": "Rahul Sharma", "note": "CBI verification 9876543210"})
    assert out["available"] is False
    assert out["reason"] == "not_configured"
    assert "9876543210" not in out["query"]


def test_enrichment_search_adds_topics_and_drops_unsafe_urls(monkeypatch):
    monkeypatch.setattr(enrichment, "settings", SimpleNamespace(exa_api_key="test-key", offline=False, exa_timeout_s=0.5))
    monkeypatch.setattr(enrichment.httpx, "post", lambda *a, **k: _Resp())
    enrichment._CACHE.clear()
    out = enrichment.lookup({"payee_name": "Rahul Sharma", "note": "digital arrest"})
    assert out["available"] is True
    assert out["result_count"] == 1
    assert out["results"][0]["url"] == "https://example.org/advisory"
    assert "digital arrest" in out["topics"]
    assert "cbi" in out["topics"]
