from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "AI Root Cause Investigation Platform"
    API_PREFIX: str = "/api"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # PostgreSQL database
    DATABASE_URL: str = "postgresql://postgres:password@localhost:5432/ai_root_cause"

    # LLM Configuration (Sprint 2+)
    LLM_PROVIDER: str = "gemini"
    LLM_MODEL: str = "gemini-3.8-flash"
    GEMINI_API_KEY: str = ""

    # Embedding Model Configuration
    EMBEDDING_PROVIDER: str = "gemini"  # gemini | openai | ollama | huggingface | mock
    EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIM: int = 1536
    EMBEDDING_API_KEY: str = ""
    OPENAI_API_KEY: str = ""
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    HF_API_KEY: str = ""

    # RAG Reranker Configuration
    RERANKER_PROVIDER: str = "hybrid"  # hybrid | cohere | jina | huggingface | none
    RERANKER_MODEL: str = ""
    RERANKER_API_KEY: str = ""
    COHERE_API_KEY: str = ""
    JINA_API_KEY: str = ""
    RERANKER_TOP_K_MULTIPLIER: int = 3

    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
