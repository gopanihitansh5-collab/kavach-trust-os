"""The scoring page works from /api/risk/model, so those numbers must be the model itself."""
from __future__ import annotations

import math

import pytest
from sklearn.metrics import roc_auc_score

from kavach.risk import FEATURES, featurize, payee_profile, risk_model, synth_dataset
from kavach.signals import SIGNALS


@pytest.mark.parametrize("amount,vpa,ctx,note", [
    (480, "sharmakirana@ptys", {}, "groceries"),
    (15000, "rohit.k.new@okhdfc", {}, ""),
    (48000, "rbi.safe.acct9@okaxis", {"on_call": True, "call_duration_s": 2820}, "verification"),
    (9999, "kyc.update.help@ybl", {"on_call": True, "call_duration_s": 900, "screen_share": True}, "kyc update"),
])
def test_published_formula_gives_the_real_score(client, amount, vpa, ctx, note):
    m = client.get("/api/risk/model").json()
    x, _ = featurize(amount, payee_profile(vpa), ctx, note=note)
    logit = m["base"] + sum(f["weight"] * (x[i] - f["typical"]) for i, f in enumerate(m["features"]))
    real = risk_model.score(amount, payee_profile(vpa), ctx, note=note)["risk_score"]
    assert 1 / (1 + math.exp(-logit)) == pytest.approx(real, abs=2e-4)


def test_every_parameter_and_answer_is_published(client):
    m = client.get("/api/risk/model").json()
    assert [f["id"] for f in m["features"]] == FEATURES
    assert [a["id"] for a in m["answers"]] == list(SIGNALS)
    assert m["policy"] == {"ask_from": 0.35, "release_below": 0.30, "block_from": 0.75, "hold_minutes": 60, "max_questions": 4}


def test_accuracy_quoted_on_the_page_holds_on_unseen_simulated_payments():
    X, y = synth_dataset(6000, seed=99)
    p = risk_model.clf.predict_proba(risk_model.scaler.transform(X))[:, 1]
    assert roc_auc_score(y, p) >= 0.925
    assert 0.93 <= (p < 0.35).mean() <= 0.96
