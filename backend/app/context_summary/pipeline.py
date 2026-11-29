"""Context Summary Pipeline Entrypoints.

Runs the 3-layer hybrid pipeline (Preprocessor -> Synthesizer -> Validator)
from either a scenario folder or an in-memory InvestigationState.
"""

import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Union

from .preprocessor import preprocess_context
from .synthesizer import generate_with_llm
from .validator import validate_and_enforce_guardrails


def _run_pipeline(
    preprocessed: Dict[str, Any],
    output_file: Optional[Union[str, Path]] = None,
) -> Dict[str, Any]:
    """Executes Layer 2 synthesis, Layer 3 guardrails, and optional JSON persistence."""
    llm_output = generate_with_llm(preprocessed)
    final_summary = validate_and_enforce_guardrails(preprocessed, llm_output)

    if output_file:
        out_path = Path(output_file)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(final_summary, f, indent=4)

    return final_summary


def run_context_summary_pipeline(
    scenario_dir: Union[str, Path],
    output_file: Optional[Union[str, Path]] = None,
) -> Dict[str, Any]:
    """Generates a validated IncidentSummary from a scenario directory on disk."""
    preprocessed = preprocess_context(data_folder=scenario_dir)
    return _run_pipeline(preprocessed, output_file=output_file)


def run_context_summary_from_state(
    incident: Dict[str, Any],
    evidences: Optional[List[Dict[str, Any]]] = None,
    output_file: Optional[Union[str, Path]] = None,
) -> Dict[str, Any]:
    """Generates a validated IncidentSummary from InvestigationState (no RAG/chunks)."""
    preprocessed = preprocess_context(incident=incident, evidences=evidences)
    return _run_pipeline(preprocessed, output_file=output_file)


if __name__ == "__main__":
    import sys

    default_dir = Path(__file__).resolve().parents[3] / "data" / "scenarios" / "scenario_01"
    target_dir = sys.argv[1] if len(sys.argv) > 1 else default_dir
    output_target = sys.argv[2] if len(sys.argv) > 2 else "incident_summary.json"

    print(f"[+] Running 3-Layer Hybrid Pipeline on: {target_dir}")
    summary = run_context_summary_pipeline(target_dir, output_target)
    print(f"[+] Success! Incident Summary generated and saved to: {output_target}")
    print(json.dumps(summary, indent=2))
