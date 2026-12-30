import os
from pathlib import Path


def load_env_file():
    env_path = Path(__file__).with_name(".env")
    if not env_path.exists():
        return
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip("\"'")
        # Override if not set at all OR if currently empty (empty string ≠ intentionally set).
        if not os.environ.get(key):
            os.environ[key] = value


load_env_file()

def _as_bool(value):
    return (value or "").strip().lower() in ("1", "true", "yes", "on")


def _split_database_url(raw_url):
    """Return (url_without_ssl_params, ssl_requested).

    PyMySQL does not accept URL query flags such as ssl=true as connect
    kwargs, so ssl-ish flags are removed from the URL and translated into
    the DB_SSL setting consumed by models.py.
    """
    base, _, query = raw_url.partition("?")
    if not query:
        return raw_url, False
    ssl_params = {"ssl", "ssl_ca", "ssl_cert", "ssl_key", "ssl_disabled",
                  "ssl_verify_cert", "ssl_verify_identity"}
    kept, ssl_hint = [], False
    for part in query.split("&"):
        key = part.split("=", 1)[0]
        if key in ssl_params:
            if key != "ssl_disabled":
                ssl_hint = True
            continue
        if part:
            kept.append(part)
    url = base + ("?" + "&".join(kept) if kept else "")
    return url, ssl_hint


APP_NAME = os.getenv("APP_NAME", "Ubwiza Boutique")
_DATABASE_URL_RAW = os.getenv("DATABASE_URL", "mysql+pymysql://root:@localhost/ubwiza")
DATABASE_URL, _URL_SSL_HINT = _split_database_url(_DATABASE_URL_RAW)
# TLS for hosted MySQL (Aiven rejects plain connections). Explicit DB_SSL wins,
# otherwise ssl flags embedded in the URL enable it.
DB_SSL = _as_bool(os.getenv("DB_SSL")) if os.getenv("DB_SSL") is not None else _URL_SSL_HINT
SECRET = os.getenv("SECRET", "")
if not SECRET:
    raise RuntimeError("SECRET is required")
PUBLIC_HOST = os.getenv("PUBLIC_HOST", "127.0.0.1")
BACKEND_HOST = os.getenv("BACKEND_HOST", "0.0.0.0")
BACKEND_PORT = int(os.getenv("PORT", os.getenv("BACKEND_PORT", "8002")))
FRONTEND_HOST = os.getenv("FRONTEND_HOST", "0.0.0.0")
FRONTEND_PORT = int(os.getenv("FRONTEND_PORT", "5173"))
UPLOAD_DIR = os.getenv("UPLOAD_DIR", "").strip() or str(Path(__file__).with_name("uploads"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "https://ubwizashop.onrender.com,"
        f"http://localhost:{FRONTEND_PORT},"
        f"http://127.0.0.1:{FRONTEND_PORT}",
    ).split(",")
    if origin.strip()
]
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_FROM = os.getenv("SMTP_FROM", SMTP_USERNAME)
SMTP_DEFAULT_TO = os.getenv("SMTP_DEFAULT_TO", SMTP_USERNAME)
SMTP_USE_TLS = os.getenv("SMTP_USE_TLS", "true").strip().lower() in ("1", "true", "yes", "on")
SMTP_TIMEOUT = int(os.getenv("SMTP_TIMEOUT", "20"))
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "Admin@123")
MANAGER_USERNAME = os.getenv("MANAGER_USERNAME", "manager")
MANAGER_PASSWORD = os.getenv("MANAGER_PASSWORD", "Manager@123")
# Token required to call POST /api/register (create a new boutique).
# Leave blank to disable self-registration (you create boutiques manually via seed).
SUPERADMIN_SECRET = os.getenv("SUPERADMIN_SECRET", "").strip()
# Platform-level superadmin credentials (not scoped to any boutique).
SUPERADMIN_USERNAME = os.getenv("SUPERADMIN_USERNAME", "superadmin").strip()
SUPERADMIN_PASSWORD = os.getenv("SUPERADMIN_PASSWORD", "").strip()
# Hot reload while developing locally. Never set RELOAD on Render.
RELOAD = _as_bool(os.getenv("RELOAD", ""))
RESEND_API_KEY = os.getenv("RESEND_API_KEY", "").strip()
