import os
import json
from typing import Any
from .state import HypothesisAgentState
from pydantic import BaseModel, Field
from groq import Groq
from dotenv import load_dotenv
from pathlib import Path
from .prompts import build_hypothesis_prompt

# node 1 task reciever
"""
    Receives the task from the Task Dispatcher,
    validates it, and extracts the required information.
"""

def task_receiver(state: HypothesisAgentState) -> dict[str, Any]:
    # Step 1: Receive task
    task = state.get("task")

    if not isinstance(task, dict):
        raise ValueError("Task is missing or invalid.")

    # Step 2: Validate 
    agent_role = task.get("agent_role")
    task_details = task.get("task")
    investigation_scope = task.get("investigation_scope", {})

    if not isinstance(agent_role, dict):
        raise ValueError("Agent role is missing or invalid.")

    if not isinstance(task_details, dict):
        raise ValueError("Task details are missing or invalid.")

    if not isinstance(investigation_scope, dict):
        raise ValueError("Investigation scope is invalid.")

    # Step 3: Extract required fields
    task_id = task.get("task_id")
    role_name = agent_role.get("role_name")
    task_title = task_details.get("title")

    # Step 4: Validate required fields
    if not isinstance(task_id, str) or not task_id.strip():
        raise ValueError("Task ID is missing or invalid.")

    if not isinstance(role_name, str) or not role_name.strip():
        raise ValueError("Role name is missing or invalid.")

    if not isinstance(task_title, str) or not task_title.strip():
        raise ValueError("Task title is missing or invalid.")

    # Step 5: Return state updates
    return {
        "task_id": task_id,
        "role_name": role_name,
        "task_title": task_title,
        "rag_filters": investigation_scope
    }


# NODE 3: HYPOTHESIS GENERATOR

BACKEND_DIR = Path(__file__).resolve().parents[3]
ENV_FILE = BACKEND_DIR / ".env.example"

load_dotenv(dotenv_path=ENV_FILE, override=True)

# LLM OUTPUT SCHEMA

class HypothesisOutput(BaseModel):
    task_id: str
    hypothesis: str
    reasoning: str
    supporting_evidence: list[str] = Field(default_factory=list)
    contradicting_evidence: list[str] = Field(default_factory=list)
    evidence_gaps: list[str] = Field(default_factory=list)


def hypothesis_generator(state: HypothesisAgentState) -> dict[str, Any]:

    # STEP 1: READ INPUT FROM STATE

    task = state.get("task")
    incident_context = state.get("incident_context")
    retrieved_chunks = state.get("retrieved_chunks", [])
    retrieved_evidence_ids = state.get("retrieved_evidence_ids", [])
    task_id = state.get("task_id")


    # STEP 2: VALIDATE INPUTS

    if not isinstance(task, dict):
        raise ValueError("Task must be a dictionary.")

    if not isinstance(incident_context, dict):
        raise ValueError("Incident context must be a dictionary.")

    if not isinstance(retrieved_chunks, list):
        raise ValueError("Retrieved chunks must be a list.")

    if not isinstance(retrieved_evidence_ids, list):
        raise ValueError("Retrieved evidence IDs must be a list.")

    if not isinstance(task_id, str) or not task_id.strip():
        raise ValueError("Valid task_id is required.")

    if not retrieved_chunks:
        raise ValueError("No retrieved evidence chunks available.")

    if not all(
        isinstance(evidence_id, str) and evidence_id.strip()
        for evidence_id in retrieved_evidence_ids
    ):
        raise ValueError("Retrieved evidence IDs must contain valid strings.")


    # STEP 3: LOAD HYPOTHESIS GENERATOR CONFIGURATION

    api_key = os.getenv("GROQ_API_KEY1")
    model_name = os.getenv("HYPOTHESIS_GROQ_MODEL")

    if not api_key:
        raise ValueError(
            "GROQ_API_KEY1 is missing from backend/.env.example"
        )

    if not model_name:
        raise ValueError(
            "HYPOTHESIS_GROQ_MODEL is missing from backend/.env.example"
        )

    client = Groq(api_key=api_key)

    # STEP 4: PREPARE PROMPT

    prompt = build_hypothesis_prompt(
        task=task,
        incident_context=incident_context,
        retrieved_chunks=retrieved_chunks,
        retrieved_evidence_ids=retrieved_evidence_ids,
        task_id=task_id
    )

    # STEP 5: CALL GROQ API

    response = client.chat.completions.create(
        model=model_name,
        messages=[
            {
                "role": "system",
                "content": (
                    "You are an expert SRE performing evidence-based "
                    "root cause analysis. Return valid JSON only. "
                    "Copy task_id exactly from EXPECTED TASK ID. "
                    "Never substitute incident_id for task_id."
                )
            },
            {
                "role": "user",
                "content": prompt
            }
        ],
        temperature=0,
        response_format={"type": "json_object"}
    )


    # STEP 6: PARSE LLM RESPONSE
    response_content = response.choices[0].message.content

    if not response_content:
        raise ValueError("LLM returned an empty response.")

    response_data = json.loads(response_content)

    result = HypothesisOutput.model_validate(response_data)

    # STEP 7: VALIDATE TASK ID

    if result.task_id != task_id:
        raise ValueError(
            f"Task ID mismatch. Expected {task_id}, "
            f"received {result.task_id}."
        )

    # STEP 8: VALIDATE EVIDENCE IDs

    available_ids = set(retrieved_evidence_ids)

    supporting_ids = set(result.supporting_evidence)
    contradicting_ids = set(result.contradicting_evidence)

    invalid_ids = (
        supporting_ids | contradicting_ids
    ) - available_ids

    if invalid_ids:
        raise ValueError(
            f"LLM generated invalid evidence IDs: {invalid_ids}"
        )

    overlapping_ids = supporting_ids & contradicting_ids

    if overlapping_ids:
        raise ValueError(
            f"Evidence IDs cannot be both supporting "
            f"and contradicting: {overlapping_ids}"
        )


    # STEP 9: RETURN UPDATED STATE
    print("\nHypothesis Generated Successfully!")

    return {
        "candidate_hypotheses": [
            result.model_dump()
        ]
    }


# NODE 4: EVIDENCE MAPPER

"""
Maps the supporting and contradicting evidence references
generated by the Hypothesis Generator to their actual
retrieved evidence chunks.

Enriches the hypothesis with evidence content and calculates
a preliminary confidence score based on evidence balance.
"""


def evidence_mapper(state: HypothesisAgentState) -> dict[str, Any]:

    # STEP 1: READ INPUT FROM STATE

    candidate_hypotheses = state.get("candidate_hypotheses", [])
    retrieved_chunks = state.get("retrieved_chunks", [])
    retrieved_evidence_ids = state.get("retrieved_evidence_ids", [])

    # STEP 2: VALIDATE INPUT DATA

    if not isinstance(candidate_hypotheses, list) or not candidate_hypotheses:
        raise ValueError("No candidate hypotheses available.")

    if not isinstance(retrieved_chunks, list) or not retrieved_chunks:
        raise ValueError("No retrieved evidence chunks available.")

    if not isinstance(retrieved_evidence_ids, list):
        raise ValueError("Retrieved evidence IDs must be a list.")

    # STEP 3: EXTRACT GENERATED HYPOTHESIS

    hypothesis = candidate_hypotheses[0]

    if not isinstance(hypothesis, dict):
        raise ValueError("Invalid hypothesis structure.")

    supporting_ids = hypothesis.get("supporting_evidence", [])
    contradicting_ids = hypothesis.get("contradicting_evidence", [])
    evidence_gaps = hypothesis.get("evidence_gaps", [])

    # STEP 4: CREATE EVIDENCE LOOKUP

    # Create a lookup dictionary using source evidence IDs.
    # This helps us find the actual content of each evidence ID.

    evidence_lookup = {}

    for chunk in retrieved_chunks:

        if not isinstance(chunk, dict):
            raise ValueError("Invalid retrieved evidence chunk.")

        source_ids = chunk.get("source_evidence_ids", [])

        if not isinstance(source_ids, list):
            raise ValueError("Source evidence IDs must be a list.")

        for evidence_id in source_ids:

            evidence_lookup.setdefault(evidence_id, []).append({

                "evidence_id": evidence_id,

                "chunk_id": chunk.get("chunk_id"),

                "content": chunk.get("content"),

                "representation_type": chunk.get("representation_type"),

                "evidence_type": chunk.get("evidence_type"),

                "service": chunk.get("service"),

                "time_range": chunk.get("time_range"),

                "similarity_score": chunk.get("similarity_score"),

                "metadata": chunk.get("metadata", {})

            })

    # STEP 5: MAP SUPPORTING EVIDENCE

    # Retrieve actual evidence content for every supporting ID.

    supporting_evidence = []

    for evidence_id in supporting_ids:

        matched_chunks = evidence_lookup.get(evidence_id, [])

        if not matched_chunks:
            raise ValueError(
                f"Supporting evidence not found: {evidence_id}"
            )

        supporting_evidence.extend(matched_chunks)

    # STEP 6: MAP CONTRADICTING EVIDENCE

    # Retrieve actual evidence content for every contradicting ID.

    contradicting_evidence = []

    for evidence_id in contradicting_ids:

        matched_chunks = evidence_lookup.get(evidence_id, [])

        if not matched_chunks:
            raise ValueError(
                f"Contradicting evidence not found: {evidence_id}"
            )

        contradicting_evidence.extend(matched_chunks)

    # STEP 7: CALCULATE PRELIMINARY CONFIDENCE SCORE

    # Confidence is calculated using the balance between
    # supporting and contradicting evidence references.
    #
    # This is a preliminary heuristic, not a probability.

    supporting_count = len(supporting_ids)
    contradicting_count = len(contradicting_ids)

    confidence = (
        (supporting_count + 1) /
        (supporting_count + contradicting_count + 2)
    )

    confidence = round(confidence, 2)

    # STEP 8: PREPARE MAPPED FINDING

    mapped_finding = {

        "task_id": hypothesis.get("task_id"),

        "finding": hypothesis.get("hypothesis"),

        "reasoning": hypothesis.get("reasoning"),

        "supporting_evidence": supporting_evidence,

        "contradicting_evidence": contradicting_evidence,

        "evidence_gaps": evidence_gaps,

        "confidence": confidence

    }

    # STEP 9: RETURN UPDATED STATE

    return {
        "mapped_finding": mapped_finding
    }

# NODE 5: POST-CHECK & EXECUTION STATUS


def post_check(state: HypothesisAgentState) -> dict[str, Any]:
    """
    STEP 1: Read mapped finding from state.
    STEP 2: Validate required fields.
    STEP 3: Validate evidence references.
    STEP 4: Validate confidence score.
    STEP 5: Update execution status.
    STEP 6: Prepare final hypothesis output.
    """

    # STEP 1: READ INPUT FROM STATE

    mapped_finding = state.get("mapped_finding", {})
    retrieved_evidence_ids = state.get("retrieved_evidence_ids", [])
    task_id = state.get("task_id")

    errors = []

    # STEP 2: VALIDATE MAPPED FINDING

    if not isinstance(mapped_finding, dict) or not mapped_finding:
        errors.append("Mapped finding is missing or invalid.")

    else:

        if not mapped_finding.get("task_id"):
            errors.append("Task ID is missing.")

        if not mapped_finding.get("finding"):
            errors.append("Finding is missing.")

        if mapped_finding.get("task_id") != task_id:
            errors.append("Task ID mismatch.")

    # STEP 3: VALIDATE EVIDENCE REFERENCES

    if isinstance(mapped_finding, dict) and mapped_finding:

        supporting = mapped_finding.get("supporting_evidence", [])
        contradicting = mapped_finding.get("contradicting_evidence", [])
        evidence_gaps = mapped_finding.get("evidence_gaps", [])

        if not isinstance(supporting, list):
            errors.append("Supporting evidence must be a list.")
            supporting = []

        if not isinstance(contradicting, list):
            errors.append("Contradicting evidence must be a list.")
            contradicting = []

        if not isinstance(evidence_gaps, list):
            errors.append("Evidence gaps must be a list.")

        supporting_ids = {
            item.get("evidence_id")
            for item in supporting
            if isinstance(item, dict)
        }

        contradicting_ids = {
            item.get("evidence_id")
            for item in contradicting
            if isinstance(item, dict)
        }

        if supporting_ids & contradicting_ids:
            errors.append(
                "Same evidence cannot be both supporting and contradicting."
            )

        valid_evidence_ids = set(retrieved_evidence_ids)

        for evidence_id in supporting_ids | contradicting_ids:
            if evidence_id not in valid_evidence_ids:
                errors.append(
                    f"Invalid evidence reference: {evidence_id}"
                )

    # STEP 4: VALIDATE CONFIDENCE SCORE

    if isinstance(mapped_finding, dict) and mapped_finding:

        confidence = mapped_finding.get("confidence")

        if not isinstance(confidence, (int, float)) or isinstance(confidence, bool):
            errors.append("Confidence must be a numeric value.")

        elif not 0 <= confidence <= 1:
            errors.append("Confidence must be between 0 and 1.")

    # STEP 5: UPDATE EXECUTION STATUS

    post_check_passed = len(errors) == 0

    status = "completed" if post_check_passed else "failed"

    # STEP 6: PREPARE FINAL OUTPUT

    hypothesis_findings = [mapped_finding] if post_check_passed else []

    return {
        "post_check_passed": post_check_passed,
        "post_check_errors": errors,
        "status": status,
        "hypothesis_findings": hypothesis_findings
    }


