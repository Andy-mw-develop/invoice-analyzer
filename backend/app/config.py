from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://facturas:facturas@localhost:5433/facturas"
    redis_url: str = "redis://localhost:6379/0"

    s3_endpoint: str = "http://localhost:9000"
    s3_access_key: str = "devaccess"
    s3_secret_key: str = "devaccess"
    s3_bucket: str = "documents"

    max_upload_mb: int = 15

    # En producción se sobrescribe con la variable de entorno JWT_SECRET
    jwt_secret: str = "dev-secret-cambiar-en-produccion"
    jwt_expire_minutes: int = 60 * 24
    cookie_secure: bool = False  # True detrás de HTTPS

    # Modelo de visión local (Ollama). Vacío = desactivado: solo OCR + reglas.
    ollama_url: str = "http://localhost:11434"
    vision_model: str = ""
    vision_timeout_seconds: float = 120


settings = Settings()
