from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str
    test_database_url: str = ""
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    secure_cookies: bool = False
    session_hours: int = 8
    environment: str = "development"
    ai_endpoint: str = ""
    ai_model: str = ""
    ai_api_key: SecretStr = SecretStr("")
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
