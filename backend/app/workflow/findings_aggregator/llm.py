
import os

from langchain_groq import ChatGroq

from .schemas import ConsolidatedRCAReport


aggregator_llm = ChatGroq(
    model="openai/gpt-oss-120b",
    temperature=0,
    api_key=os.getenv("GROQ_API_KEY")
)


structured_aggregator_llm = aggregator_llm.with_structured_output(
    ConsolidatedRCAReport,
    method="json_schema"
)
