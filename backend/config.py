import os
import secrets
from pydantic_settings import BaseSettings


_EPHEMERAL_JWT_SECRET = secrets.token_urlsafe(48)


class Settings(BaseSettings):
    brand_name: str = "Findwell"
    database_url: str = ""
    db_host: str = ""
    db_port: int = 4000
    db_user: str = ""
    db_password: str = ""
    db_name: str = ""
    db_ssl: str = ""
    jwt_secret: str = ""
    jwt_expire_minutes: int = 480
    admin_email: str = "admin@medicaps.ac.in"
    admin_password: str = "Findwell@123"
    seed_demo: bool = True
    cookie_secure: bool = True
    notif_retention_days: int = 90
    match_threshold: int = 55
    login_max_fails: int = 5
    login_lock_minutes: int = 15

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
if not settings.jwt_secret or len(settings.jwt_secret.strip()) < 16:
    settings.jwt_secret = _EPHEMERAL_JWT_SECRET


def env_str(name: str, fallback: str = "") -> str:
    val = os.getenv(name)
    if val is not None:
        return val.strip()
    return fallback.strip()


def env_bool(name: str, default: bool) -> bool:
    val = os.getenv(name)
    if val is None or not val.strip():
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")
