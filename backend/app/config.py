from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://facturas:facturas@localhost:5432/facturas"
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "devaccess"
    s3_secret_key: str = "devaccess"
    s3_bucket: str = "documents"

    max_upload_mb: int = 15


settings = Settings()
