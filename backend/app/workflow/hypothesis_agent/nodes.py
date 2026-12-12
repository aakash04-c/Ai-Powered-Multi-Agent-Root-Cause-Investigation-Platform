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
