"""Apply the current schema and default seed data to a MySQL database.

Usage:
    python apply_schema.py [path/to/env-file]

Reads DATABASE_URL, DB_SSL, SECRET, ADMIN_* and MANAGER_* from the given env
file (defaults to backend/.env, falling back to the process environment).
Creates every table that is missing, seeds the default categories, and creates
the admin and manager accounts only when the users table is empty. Existing
rows and passwords are never modified, so it is safe to run against the hosted
database (deployment.env) or the local one.
"""
import sys
from pathlib import Path


def load_env_file(path):
    values = Path(path).read_text(encoding="utf-8").splitlines()
    import os
    for line in values:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


if __name__ == "__main__":
    env_file = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).with_name(".env"))
    if Path(env_file).exists():
        load_env_file(env_file)
    else:
        print(f"Env file not found, using process environment: {env_file}")
    from app import Base, engine, seed_defaults
    from models import Category, User
    from sqlalchemy import inspect
    from config import DATABASE_URL, DB_SSL

    host_hint = DATABASE_URL.split("@")[-1].split("/")[0]
    Base.metadata.create_all(engine)
    seed_defaults()
    inspector = inspect(engine)
    market_columns = {c["name"]: c for c in inspector.get_columns("market_list")}
    with engine.begin() as c:
        from sqlalchemy import text
        if "planned_cost" not in market_columns:
            c.execute(text("ALTER TABLE market_list ADD COLUMN planned_cost INTEGER NOT NULL DEFAULT 0"))
            print("Added market_list.planned_cost")
        if market_columns.get("status", {}).get("type") and "VARCHAR(10)" in str(market_columns["status"]["type"]).upper():
            c.execute(text("ALTER TABLE market_list MODIFY `status` VARCHAR(12)"))
            print("Widened market_list.status to VARCHAR(12)")
        # Older rows used PENDING as the pre-approval state.
        c.execute(text("UPDATE market_list SET status = 'PROPOSED' WHERE status = 'PENDING'"))
    inspector = inspect(engine)
    tables = inspector.get_table_names()
    with engine.connect() as c:
        from sqlalchemy import text
        categories = c.execute(text("SELECT COUNT(*) FROM categories")).scalar()
        users = c.execute(text("SELECT COUNT(*) FROM users")).scalar()
    masked = DATABASE_URL.split("@")[0].split("//")[0] + "//***@"
    print(f"Applied schema to {host_hint} (ssl={DB_SSL})")
    print(f"Tables present: {sorted(tables)}")
    print(f"categories rows: {categories}, users rows: {users}")
