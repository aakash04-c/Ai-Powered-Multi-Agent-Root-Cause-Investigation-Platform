"""Tests for how the Context Summary picks records from long telemetry lists.

Pure Python: no database and no network. The Groq call is always replaced by a fake.
Run with:  python -m pytest tests/test_context_summary_selection.py --noconftest -q
"""

import pytest

from app.context_summary import synthesizer as syn
from app.context_summary.pipeline import run_context_summary_from_state
from app.context_summary.schemas import IncidentSummary
from app.services.groq_client import is_rate_limit_error

SLOTS = 13  # records per source in the first (largest) tier


def _word(i):
    """A message that is different for every i and has no digits (digits are ignored when comparing)."""
    return "event " + chr(97 + i // 26) + chr(97 + i % 26)


def _info(i):
    return {"level": "INFO", "message": _word(i), "seq": i}


def _logs_with_error_in_middle():
    records = [_info(i) for i in range(100)]
    records[50] = {"level": "ERROR", "message": "ConfigParseError: bad value '5O'", "seq": 50}
    return records


def _texts(selected):
    return [r["message"] for r in selected["records"]]


def test_short_source_is_sent_in_full():
    records = [_info(i) for i in range(SLOTS)]
    out = syn._compact_raw_for_prompt({"app.log": records})
    assert out["app.log"] == records
    assert "_truncated" not in out["app.log"]


def test_error_in_the_middle_is_kept():
    out = syn._compact_raw_for_prompt({"app.log": _logs_with_error_in_middle()})
    assert out["app.log"]["_truncated"] is True
    assert any("ConfigParseError" in m for m in _texts(out["app.log"]))


def test_each_distinct_error_is_kept_and_repeats_are_counted():
    records = [_info(i) for i in range(40)]
    records += [{"level": "ERROR", "message": f"db timeout after {i}s"} for i in range(20)]
    records += [{"level": "FATAL", "message": f"pod {i} crashed"} for i in range(25)]
    records += [{"level": "ERROR", "message": "rollout undo failed"}] * 3
    out = syn._select_records(records, SLOTS, 240)
    by_text = {r["message"]: r for r in out["records"] if r["level"] != "INFO"}
    assert len(by_text) == 3  # one example per distinct message
    assert by_text["db timeout after 0s"]["_occurrences_in_source"] == 20
    assert by_text["pod 0 crashed"]["_occurrences_in_source"] == 25
    assert by_text["rollout undo failed"]["_occurrences_in_source"] == 3


def test_warnings_come_after_errors_but_before_plain_info():
    records = [_info(i) for i in range(60)]
    records[30] = {"level": "WARN", "message": "retrying upstream"}
    records[45] = {"level": "ERROR", "message": "upstream down"}
    out = syn._select_records(records, SLOTS, 240)
    texts = _texts(out)
    assert "retrying upstream" in texts and "upstream down" in texts


def test_first_and_last_records_are_kept():
    records = _logs_with_error_in_middle()
    out = syn._select_records(records, SLOTS, 240)
    assert out["records"][0]["message"] == records[0]["message"]
    assert out["records"][-1]["message"] == records[-1]["message"]


def test_original_order_is_kept_and_slot_limit_respected():
    out = syn._select_records(_logs_with_error_in_middle(), SLOTS, 240)
    seqs = [r["seq"] for r in out["records"]]
    assert len(out["records"]) <= SLOTS
    assert out["records_shown"] == len(out["records"])
    assert seqs == sorted(seqs)


def test_explicit_info_level_beats_error_words():
    assert syn._record_severity({"level": "INFO", "message": "error budget is fine"}) == 2
    assert syn._record_severity({"level": "ERROR", "message": "all good"}) == 0
    assert syn._record_severity({"level": "WARNING", "message": "slow"}) == 1


def test_records_without_a_level_use_error_words():
    assert syn._record_severity({"text": "checkout pods are crashing again"}) == 0
    assert syn._record_severity({"text": "lunch order placed"}) == 2
    assert syn._record_severity("HTTP 503 from gateway") == 0


def test_numbers_do_not_make_messages_look_different():
    assert syn._pattern_key({"message": "timeout after 30s on pod 12"}) == syn._pattern_key(
        {"message": "Timeout after 45s on pod 99"}
    )


def test_every_error_kind_survives_the_smallest_tier():
    records = [_info(i) for i in range(100)]
    for n, k in enumerate((10, 30, 60, 90)):
        records[k] = {"level": "ERROR", "message": f"failure kind {chr(97 + n)}", "seq": k}
    selected = syn._select_records(records, 4, 120)
    texts = _texts(selected)
    assert all(f"failure kind {c}" in texts for c in "abcd")


def test_big_quiet_source_cannot_squeeze_out_error_kinds():
    metrics = [{f"col{c}": "x" * 60 + str(i) for c in range(30)} for i in range(100)]
    logs = [_info(i) for i in range(100)]
    for n, k in enumerate((10, 30, 60, 90)):
        logs[k] = {"level": "ERROR", "message": f"failure kind {chr(97 + n)}", "seq": k}
    raw = {"metrics.csv": metrics, "logs.jsonl": logs, "slack.json": [_info(i) for i in range(40)]}
    text = str(syn._compact_raw_for_prompt(raw))
    assert all(f"failure kind {c}" in text for c in "abcd")


def test_coverage_numbers_and_warning_text():
    raw = {"app.log": [_info(i) for i in range(100)]}  # 100 different messages, nothing flagged
    selected = syn._compact_raw_for_prompt(raw)["app.log"]
    assert selected["total_records"] == 100
    assert selected["records_shown"] == SLOTS
    assert selected["records_not_represented"] == 100 - SLOTS
    warnings = syn._coverage_warnings(raw)
    assert len(warnings) == 1 and "app.log" in warnings[0]
    assert not is_rate_limit_error(warnings[0])  # must not look like a Groq limit error


def test_repeated_messages_are_not_reported_as_missing():
    raw = {"app.log": [{"level": "ERROR", "message": f"db timeout after {i}s"} for i in range(80)]}
    assert syn._coverage_warnings(raw) == []


def test_small_sources_give_no_warning():
    assert syn._coverage_warnings({"app.log": [_info(i) for i in range(10)], "incident.json": {"a": 1}}) == []


@pytest.fixture
def offline(monkeypatch):
    monkeypatch.setattr(syn, "reload_env_if_changed", lambda: None)
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")


def _incident():
    return {"incident_id": "inc-1", "title": "Checkout down", "severity": "SEV2",
            "affected_service": "checkout", "started_at": "2026-01-01T10:20:00Z"}


def _evidences(n):
    return [{"source_name": "app.log", "evidence_type": "application_log",
             "payload": {"level": "INFO", "message": _word(i), "service": "checkout"},
             "event_time": f"2026-01-01T10:{i % 60:02d}:00Z"} for i in range(n)]


def test_warning_reaches_final_summary_when_llm_fails(offline, monkeypatch):
    monkeypatch.setattr(syn, "_call_groq_api", lambda prompt, key: (None, "forced failure"))
    summary = run_context_summary_from_state(_incident(), _evidences(80))
    IncidentSummary(**summary)  # same shape as before
    warnings = summary["readiness_verdict"]["quality_warnings"]
    assert any("reviewed only part of 'app.log'" in w for w in warnings)


def test_warning_reaches_final_summary_when_llm_works(offline, monkeypatch):
    fake = {"readiness_verdict": {"status": "READY", "can_dispatch_workers": True, "quality_warnings": ["llm note"]},
            "available_evidence": [], "key_observations": [], "evidence_gaps": []}
    monkeypatch.setattr(syn, "_call_groq_api", lambda prompt, key: (fake, None))
    summary = run_context_summary_from_state(_incident(), _evidences(80))
    warnings = summary["readiness_verdict"]["quality_warnings"]
    assert "llm note" in warnings and any("reviewed only part" in w for w in warnings)
    assert [e["evidence_id"] for e in summary["available_evidence"]]  # sources still listed


def test_error_line_is_inside_the_prompt_sent_to_the_llm(offline, monkeypatch):
    seen = {}

    def fake_call(prompt, key):
        seen["prompt"] = prompt
        return {"readiness_verdict": {}, "available_evidence": [], "key_observations": [], "evidence_gaps": []}, None

    monkeypatch.setattr(syn, "_call_groq_api", fake_call)
    evidences = _evidences(100)
    evidences[50]["payload"] = {"level": "ERROR", "message": "ConfigParseError: bad value", "service": "checkout"}
    run_context_summary_from_state(_incident(), evidences)
    assert "ConfigParseError" in seen["prompt"]
