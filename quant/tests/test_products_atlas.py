"""Lane M, M2: risk.mc_atlas and risk.mc_intraday on fixture data; the deck's mc_var."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pandas as pd
import pytest
from lane_m_harness import is_label, publish_artifact

from ohcamel_quant.api.routers import deck
from ohcamel_quant.deck.clock import rule_clock
from ohcamel_quant.jobs.artifacts import ArtifactSpec
from ohcamel_quant.jobs.context import JobContext
from ohcamel_quant.products import atlas


def ctx(market, threads=1):
    return JobContext(job_id="t", params={}, threads=threads, progress_fn=lambda f, m: None,
                      cancelled_fn=lambda: False, _market=market)


def test_atlas_artifact_on_fixtures(market):
    spec = atlas.run({"n_paths": 20_000, "members": False}, ctx(market))
    assert isinstance(spec, ArtifactSpec) and spec.verdict == "DESCRIPTIVE ONLY"
    assert is_label(spec.verdict_detail)
    s = spec.tables["summary"]
    assert set(s["book"]) == set(deck.BOOKS)
    assert len(s) == len(deck.BOOKS) * 2 * 2 * 3  # methods x horizons x alphas
    assert (s["var_usd"] == s["var"] * s["notional"]).all()
    e = spec.tables["euler"]
    core = e[(e["book"] == "core") & (e["alpha"] == 0.99)]
    es = s[(s["book"] == "core") & (s["method"] == "fhs") & (s["horizon"] == 1) & (s["alpha"] == 0.99)]["es"].iloc[0]
    assert core["es_contribution"].sum() == pytest.approx(es, rel=1e-12)
    assert spec.tables["members"].empty and spec.data_asof == "2026-06-01"  # the fixtures' last session
    assert any("fixture" in str(p.get("source")) for p in spec.provenance)


def test_members_without_history_get_a_reason_not_a_number(market):
    spec = atlas.run({"n_paths": 5_000, "member_paths": 5_000, "members": ["SPY", "NOPE"]}, ctx(market))
    m = spec.tables["members"].set_index("ticker")
    assert (m.loc["SPY", "var"] > 0).all() and len(m.loc[["SPY"]]) == 4  # 2 horizons x 2 alphas
    assert pd.isna(m.loc["NOPE", "var"]) and m.loc["NOPE", "reason"]


def test_a_member_the_warehouse_cannot_serve_is_a_reason_and_no_vendor_is_asked(market, tmp_path, monkeypatch):
    # The droplet's WBD, 2026-12-01: one stale bar in the warehouse, so the read fell through to Yahoo and the
    # artifact could not be regenerated from an export (check-done 5). A member is read from the warehouse only.
    from datetime import UTC, datetime

    from ohcamel_quant.config import Settings
    from ohcamel_quant.data.market import MarketData
    from ohcamel_quant.jobs.provenance import Recorder, RecordingMarket
    from ohcamel_quant.warehouse import freshness
    from ohcamel_quant.warehouse.db import open_rw
    from ohcamel_quant.warehouse.fixture_db import build_fixture_warehouse

    wh = build_fixture_warehouse(tmp_path / "wh.duckdb", requested_start="1990-01-01")   # full history asked for
    with open_rw(wh) as con:   # QQQ stops trading in March; SPY goes on to the fixtures' last session
        con.execute("DELETE FROM bars_daily WHERE ticker = 'QQQ' AND date > DATE '2026-03-02'")
        con.execute("UPDATE ingest_log SET data_asof = DATE '2026-03-02' WHERE dataset = 'bars_daily' AND key = 'QQQ'")
    monkeypatch.setattr(freshness, "_now", lambda: datetime(2026, 6, 2, 14, 0, tzinfo=UTC))
    rec = Recorder()
    m = RecordingMarket(MarketData(Settings(offline=True, data_dir=tmp_path, warehouse_path=wh)), rec)
    c = JobContext(job_id="t", params={}, threads=1, progress_fn=lambda f, m: None, cancelled_fn=lambda: False,
                   _market=m._market, recorder=rec)
    spec = atlas.run({"n_paths": 5_000, "member_paths": 5_000, "members": ["SPY", "QQQ"]}, c)
    mem = spec.tables["members"].set_index("ticker")
    assert (mem.loc["SPY", "var"] > 0).all(), mem.loc["SPY", "reason"]
    assert pd.isna(mem.loc["QQQ", "var"])
    assert "stale: QQQ (data_asof 2026-03-02)" in mem.loc["QQQ", "reason"] and "no vendor" in mem.loc["QQQ", "reason"]
    member_reads = [r for r in rec.reads if r["name"].startswith('market.returns{"args":[["')
                    and "warehouse_only" in r["name"]]
    assert [r["source"] for r in member_reads] == ["warehouse:fixture:alpaca"]   # SPY's; QQQ's read never happened
    assert all(r["regenerable"] for r in member_reads)


def test_members_are_fhs_only_at_the_member_alphas(market, monkeypatch):
    """Members store FHS rows at 97.5% and 99%, 1 and 10 days, and nothing else is computed for them."""
    from ohcamel_quant import kernels

    calls, real = [], kernels.copula_t_paths

    def counted(*a, **k):
        calls.append(a[0].shape[1])  # assets in the simulated book
        return real(*a, **k)

    monkeypatch.setattr(kernels, "copula_t_paths", counted)
    spec = atlas.run({"n_paths": 5_000, "member_paths": 5_000, "members": ["SPY"]}, ctx(market))
    assert len(calls) == len(deck.BOOKS) * 2  # the books' two copula horizons; none for the member
    m = spec.tables["members"]
    assert set(m["method"]) == {"fhs"}
    assert {(int(h), float(a)) for h, a in zip(m["horizon"], m["alpha"], strict=True)} == {
        (h, a) for h in (1, 10) for a in atlas.MEMBER_ALPHAS}
    assert atlas.MEMBER_ALPHAS == (0.975, 0.99) and atlas.MEMBER_METHODS == ("fhs",)


def test_intraday_and_the_deck_field(market, tmp_path, monkeypatch):
    spec = atlas.run_intraday({"n_paths": 20_000}, ctx(market))
    s = spec.tables["summary"]
    assert set(s["method"]) == {"fhs", "copula_t"} and (s["alpha"] == 0.99).all()
    db, root = tmp_path / "jobs.sqlite", tmp_path / "artifacts"
    now = datetime.now(UTC)
    publish_artifact(db, root, "risk.mc_intraday", spec.tables, verdict="DESCRIPTIVE ONLY", finished=now)
    weights = {h["ticker"]: h["weight"] for h in deck.BOOKS["core"]["holdings"]}
    got = atlas.intraday_for(weights, now=now, db_path=db)
    row = s[(s["book"] == "core") & (s["method"] == "fhs")].iloc[0]
    assert got["book"] == "core" and got["var_usd"] == pytest.approx(row["var_usd"]) and got["stale"] is False
    assert got["horizon_days"] == 1 and got["method"] == "fhs" and got["as_of"]  # Lane F's mcVarOf needs as_of
    assert atlas.intraday_for({"SPY": 1.0}, now=now, db_path=db) is None  # not a reference book
    assert atlas.intraday_for(weights, now=now + timedelta(hours=2), db_path=db)["stale"] is True  # max_age 35m
    monkeypatch.setattr(atlas, "DEFAULT_DB", db)
    reading = deck.build_reading(deck.book_request("core"), market, now=now, clock=rule_clock(now))
    assert reading["mc_var"]["var_usd"] == pytest.approx(row["var_usd"])


def test_the_deck_never_fails_on_the_batch_tier(market, monkeypatch):
    monkeypatch.setattr(atlas, "intraday_for", lambda *a, **k: 1 / 0)
    now = datetime.now(UTC)
    reading = deck.build_reading(deck.book_request("core"), market, now=now, clock=rule_clock(now))
    assert reading.get("mc_var") is None
