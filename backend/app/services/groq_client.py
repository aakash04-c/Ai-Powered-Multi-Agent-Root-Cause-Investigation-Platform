"""Shared Groq JSON chat-completion client."""

import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, Optional

import httpx
from dotenv import load_dotenv

for _env_path in (
    Path(__file__).resolve().parents[2] / ".env",
    Path(__file__).resolve().parents[3] / ".env",
    None,
):
    load_dotenv(_env_path, override=True)


class GroqClientError(RuntimeError):
    """Raised when Groq LLM is unconfigured, unreachable, or returns invalid JSON."""


def _rate_limit_wait_seconds(resp: httpx.Response) -> float:
    header_val = resp.headers.get("retry-after")
    if header_val:
        try:
            return min(max(float(header_val) + 1.0, 2.0), 30.0)
        except ValueError:
            pass
    match = re.search(r"try again in\s*([0-9.]+)s", resp.text, re.IGNORECASE)
    if match:
        return min(max(float(match.group(1)) + 2.0, 2.0), 30.0)
    return 15.0


def call_groq_json(
    system_prompt: str,
    user_prompt: str,
    *,
    temperature: float = 0.1,
    timeout: float = 60.0,
    model_override: Optional[str] = None,
) -> Dict[str, Any]:
    """Calls Groq chat completions API requesting JSON output and returns parsed dict."""
    api_key = os.getenv("GROQ_API_KEY", "").strip().strip('"').strip("'")
    if not api_key:
        raise GroqClientError("GROQ_API_KEY is not configured.")

    model = (model_override or os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")).strip()
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "response_format": {"type": "json_object"},
        "temperature": temperature,
    }

    for attempt in range(3):
        try:
            resp = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers=headers,
                json=payload,
                timeout=timeout,
            )
        except Exception as exc:
            raise GroqClientError(f"Groq API request failed: {exc}") from exc

        if resp.status_code == 429 and attempt < 2:
            time.sleep(_rate_limit_wait_seconds(resp))
            continue
        break

    if resp.status_code != 200:
        raise GroqClientError(f"Groq API returned {resp.status_code}: {resp.text}")

    try:
        body = resp.json()
        content = body["choices"][0]["message"]["content"]
        parsed = json.loads(content)
    except Exception as exc:
        raise GroqClientError(f"Invalid JSON payload returned by Groq: {exc}") from exc

    if not isinstance(parsed, dict):
        raise GroqClientError("Groq response JSON root must be an object.")

    usage = body.get("usage")
    if isinstance(usage, dict) and "_usage" not in parsed:
        parsed["_usage"] = usage

    return parsed
