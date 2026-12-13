
import pytest

from app.workflow.hypothesis_agent.nodes import (
    evidence_mapper,
    post_check
)
def test_evidence_mapper_with_supporting_evidence():

    state = {
        "task_id": "TASK-101",

        "candidate_hypotheses": [
            {
                "task_id": "TASK-101",
                "hypothesis": "Database connection pool exhausted",
                "reasoning": "Logs show repeated connection timeout errors.",
                "supporting_evidence": ["EV-101"],
                "contradicting_evidence": [],
                "evidence_gaps": []
            }
        ],

        "retrieved_evidence_ids": ["EV-101"],

        "retrieved_chunks": [
            {
                "chunk_id": "CHUNK-1",
                "source_evidence_ids": ["EV-101"],
                "content": "Database connection timeout detected.",
                "representation_type": "log",
                "evidence_type": "error",
                "service": "database",
                "time_range": "10:00-10:05",
                "similarity_score": 0.95,
                "metadata": {}
            }
        ]
    }

    result = evidence_mapper(state)

    mapped = result["mapped_finding"]

    assert mapped["task_id"] == "TASK-101"
    assert mapped["finding"] == "Database connection pool exhausted"

    assert len(mapped["supporting_evidence"]) == 1

    assert mapped["supporting_evidence"][0]["evidence_id"] == "EV-101"

    assert mapped["confidence"] == 0.67


def test_evidence_mapper_with_contradicting_evidence():

    state = {
        "task_id": "TASK-102",

        "candidate_hypotheses": [
            {
                "task_id": "TASK-102",
                "hypothesis": "Database connection pool exhausted",
                "reasoning": "Investigation found possible connection issues.",
                "supporting_evidence": [],
                "contradicting_evidence": ["EV-102"],
                "evidence_gaps": []
            }
        ],

        "retrieved_evidence_ids": ["EV-102"],

        "retrieved_chunks": [
            {
                "chunk_id": "CHUNK-2",
                "source_evidence_ids": ["EV-102"],
                "content": "Database connections are operating normally.",
                "representation_type": "log",
                "evidence_type": "info",
                "service": "database",
                "time_range": "10:00-10:05",
                "similarity_score": 0.90,
                "metadata": {}
            }
        ]
    }

    result = evidence_mapper(state)

    mapped = result["mapped_finding"]

    assert len(mapped["contradicting_evidence"]) == 1

    assert mapped["contradicting_evidence"][0]["evidence_id"] == "EV-102"

    assert mapped["confidence"] == 0.33


def test_evidence_mapper_with_missing_evidence():

    state = {
        "task_id": "TASK-103",

        "candidate_hypotheses": [
            {
                "task_id": "TASK-103",
                "hypothesis": "Database connection failure",
                "reasoning": "Possible database issue.",
                "supporting_evidence": ["EV-999"],
                "contradicting_evidence": [],
                "evidence_gaps": []
            }
        ],

        "retrieved_evidence_ids": ["EV-101"],

        "retrieved_chunks": [
            {
                "chunk_id": "CHUNK-1",
                "source_evidence_ids": ["EV-101"],
                "content": "Database is operational.",
                "metadata": {}
            }
        ]
    }

    with pytest.raises(ValueError, match="Supporting evidence not found"):
        evidence_mapper(state)


def test_post_check_with_valid_finding():

    state = {
        "task_id": "TASK-101",

        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "Database connection pool exhausted",
            "reasoning": "Repeated connection timeout errors.",
            "supporting_evidence": [
                {
                    "evidence_id": "EV-101",
                    "content": "Database connection timeout detected."
                }
            ],
            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 0.67
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is True
    assert result["post_check_errors"] == []
    assert result["status"] == "completed"
    assert len(result["hypothesis_findings"]) == 1

def test_post_check_with_task_id_mismatch():

    state = {
        "task_id": "TASK-101",

        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-999",
            "finding": "Database connection failure",
            "reasoning": "Connection timeout detected.",
            "supporting_evidence": [
                {
                    "evidence_id": "EV-101",
                    "content": "Connection timeout."
                }
            ],
            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 0.67
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False
    assert "Task ID mismatch." in result["post_check_errors"]
    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == [] 



def test_post_check_with_overlapping_evidence():

    state = {
        "task_id": "TASK-101",
        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "Database connection failure",
            "reasoning": "Database logs show errors.",

            "supporting_evidence": [
                {"evidence_id": "EV-101"}
            ],

            "contradicting_evidence": [
                {"evidence_id": "EV-101"}
            ],

            "evidence_gaps": [],
            "confidence": 0.5
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False

    assert (
        "Same evidence cannot be both supporting and contradicting."
        in result["post_check_errors"]
    )

    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == []


def test_post_check_with_invalid_evidence_id():

    state = {
        "task_id": "TASK-101",
        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "Database connection failure",
            "reasoning": "Connection timeout detected.",

            "supporting_evidence": [
                {"evidence_id": "EV-999"}
            ],

            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 0.67
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False
    assert "Invalid evidence reference: EV-999" in result["post_check_errors"]
    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == []


def test_post_check_with_missing_finding():

    state = {
        "task_id": "TASK-101",
        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "",
            "reasoning": "Database connection issue.",

            "supporting_evidence": [
                {"evidence_id": "EV-101"}
            ],

            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 0.67
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False
    assert "Finding is missing." in result["post_check_errors"]
    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == []  


def test_post_check_with_invalid_confidence():

    state = {
        "task_id": "TASK-101",
        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "Database connection failure",
            "reasoning": "Connection timeout detected.",
            "supporting_evidence": [
                {"evidence_id": "EV-101"}
            ],
            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 1.5
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False
    assert "Confidence must be between 0 and 1." in result["post_check_errors"]
    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == []



def test_post_check_with_invalid_confidence():

    state = {
        "task_id": "TASK-101",
        "retrieved_evidence_ids": ["EV-101"],

        "mapped_finding": {
            "task_id": "TASK-101",
            "finding": "Database connection failure",
            "reasoning": "Connection timeout detected.",

            "supporting_evidence": [
                {"evidence_id": "EV-101"}
            ],

            "contradicting_evidence": [],
            "evidence_gaps": [],
            "confidence": 1.5
        }
    }

    result = post_check(state)

    assert result["post_check_passed"] is False
    assert "Confidence must be between 0 and 1." in result["post_check_errors"]
    assert result["status"] == "failed"
    assert result["hypothesis_findings"] == []