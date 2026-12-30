"""Apply the current schema and seed data to a MySQL database.

Usage:
    python apply_schema.py [path/to/env-file]

Safe to run on both a fresh DB and an existing single-tenant DB — it will
migrate the existing data into the multi-tenant structure by wrapping all
existing rows in a default "Ubwiza Boutique" row if none exist yet.
"""
import sys
from pathlib import Path


def load_env_file(path):
    import os
    for line in Path(path).read_text(encoding="utf-8").splitlines():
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

    from sqlalchemy import inspect, text
    from config import DATABASE_URL, DB_SSL, APP_NAME
    from models import Base, engine, Session, Boutique, User, Category, DEFAULT_CATEGORIES
    import re, os, hashlib

    # 1. Create all tables that don't exist yet (new installs & new tables).
    Base.metadata.create_all(engine)
    print("Tables ensured.")

    inspector = inspect(engine)
    tables = set(inspector.get_table_names())

    with engine.begin() as c:
        # -------------------------------------------------------------------
        # 2. Migration: add boutique_id to tables that existed before this
        #    multi-tenant refactor.  We check column-by-column so running
        #    this script twice is always safe.
        # -------------------------------------------------------------------
        TENANT_TABLES = [
            "users", "products", "categories", "customer_requests",
            "market_list", "transactions", "stock_movements", "processed_sync_keys",
        ]
        for tbl in TENANT_TABLES:
            if tbl not in tables:
                continue
            cols = {col["name"] for col in inspector.get_columns(tbl)}
            if "boutique_id" not in cols:
                # Add nullable first so existing rows don't violate NOT NULL.
                c.execute(text(f"ALTER TABLE `{tbl}` ADD COLUMN boutique_id INTEGER NULL"))
                print(f"Added boutique_id to {tbl}")

        # 3. Ensure the boutiques table is populated; create a default boutique
        #    to absorb all pre-existing rows that have boutique_id = NULL.
        slug = re.sub(r"[^a-z0-9]+", "-", APP_NAME.lower()).strip("-") or "ubwiza"
        existing_bid = c.execute(text("SELECT id FROM boutiques LIMIT 1")).scalar()
        if not existing_bid:
            c.execute(text(
                "INSERT INTO boutiques (name, slug, owner_email, active, created_at) "
                "VALUES (:n, :s, '', 1, NOW())"
            ), {"n": APP_NAME, "s": slug})
            existing_bid = c.execute(text("SELECT LAST_INSERT_ID()")).scalar()
            print(f"Created default boutique id={existing_bid} name='{APP_NAME}'")
        else:
            print(f"Default boutique already exists id={existing_bid}")

        # 4. Back-fill boutique_id = existing_bid for every NULL row.
        for tbl in TENANT_TABLES:
            if tbl not in tables:
                continue
            cols = {col["name"] for col in inspector.get_columns(tbl)}
            if "boutique_id" in cols:
                result = c.execute(text(f"UPDATE `{tbl}` SET boutique_id = :b WHERE boutique_id IS NULL"), {"b": existing_bid})
                if result.rowcount:
                    print(f"Back-filled {result.rowcount} rows in {tbl}")

        # 5. Ensure the old global UNIQUE (sku) on products is gone; the new
        #    unique key is (boutique_id, sku).
        try:
            idx_rows = c.execute(text("SHOW INDEX FROM products WHERE Key_name = 'sku'")).fetchall()
            if idx_rows:
                c.execute(text("ALTER TABLE products DROP INDEX sku"))
                print("Dropped old global sku unique index")
        except Exception:
            pass

        # 6. Ensure the old global UNIQUE (username) on users is gone.
        try:
            idx_rows = c.execute(text("SHOW INDEX FROM users WHERE Key_name = 'username'")).fetchall()
            if idx_rows:
                c.execute(text("ALTER TABLE users DROP INDEX username"))
                print("Dropped old global username unique index")
        except Exception:
            pass

        # 7. Seed default categories for the default boutique if none exist.
        cat_count = c.execute(text("SELECT COUNT(*) FROM categories WHERE boutique_id = :b"), {"b": existing_bid}).scalar()
        if not cat_count:
            for cat in DEFAULT_CATEGORIES:
                c.execute(text("INSERT IGNORE INTO categories (boutique_id, name) VALUES (:b, :n)"), {"b": existing_bid, "n": cat})
            print(f"Seeded {len(DEFAULT_CATEGORIES)} default categories")

        # 8. Seed admin/manager accounts for the default boutique if none exist.
        user_count = c.execute(text("SELECT COUNT(*) FROM users WHERE boutique_id = :b"), {"b": existing_bid}).scalar()
        if not user_count:
            admin_user = os.getenv("ADMIN_USERNAME", "admin")
            admin_pass = os.getenv("ADMIN_PASSWORD", "Admin@123")
            mgr_user   = os.getenv("MANAGER_USERNAME", "manager")
            mgr_pass   = os.getenv("MANAGER_PASSWORD", "Manager@123")

            def _hash(p):
                salt = __import__("os").urandom(16).hex()
                return salt + "$" + hashlib.pbkdf2_hmac("sha256", p.encode(), salt.encode(), 200_000).hex()

            c.execute(text(
                "INSERT INTO users (boutique_id, username, password_hash, role, active, created_at) "
                "VALUES (:b, :u, :h, 'admin', 1, NOW())"
            ), {"b": existing_bid, "u": admin_user, "h": _hash(admin_pass)})
            c.execute(text(
                "INSERT INTO users (boutique_id, username, password_hash, role, active, created_at) "
                "VALUES (:b, :u, :h, 'manager', 1, NOW())"
            ), {"b": existing_bid, "u": mgr_user, "h": _hash(mgr_pass)})
            print(f"Seeded admin '{admin_user}' and manager '{mgr_user}' for boutique {existing_bid}")

        # 9. Legacy market_list column widening (from earlier migration).
        ml_cols = {col["name"]: col for col in inspector.get_columns("market_list")}
        if "planned_cost" not in ml_cols:
            c.execute(text("ALTER TABLE market_list ADD COLUMN planned_cost INTEGER NOT NULL DEFAULT 0"))
            print("Added market_list.planned_cost")
        if ml_cols.get("status") and "VARCHAR(10)" in str(ml_cols.get("status", {}).get("type", "")).upper():
            c.execute(text("ALTER TABLE market_list MODIFY `status` VARCHAR(12)"))
            print("Widened market_list.status to VARCHAR(12)")
        c.execute(text("UPDATE market_list SET status = 'PROPOSED' WHERE status = 'PENDING'"))

        # 10. Add role_id column to users if missing.
        u_cols = {col["name"] for col in inspector.get_columns("users")}
        if "role_id" not in u_cols:
            c.execute(text("ALTER TABLE users ADD COLUMN role_id INTEGER NULL"))
            print("Added users.role_id")

        # 10b. Widen role column if it was VARCHAR(10) — superadmin needs 10+ chars.
        u_col_types = {col["name"]: str(col.get("type","")) for col in inspector.get_columns("users")}
        if "10" in u_col_types.get("role",""):
            c.execute(text("ALTER TABLE users MODIFY COLUMN `role` VARCHAR(15) NOT NULL DEFAULT ''"))
            print("Widened users.role to VARCHAR(15)")

        # 10c. Migrate superadmins table into users (boutique_id=NULL, role='superadmin').
        if "superadmins" in tables:
            sa_rows = c.execute(text("SELECT username, password_hash, active FROM superadmins")).fetchall()
            for sa_username, sa_hash, sa_active in sa_rows:
                exists = c.execute(
                    text("SELECT id FROM users WHERE username = :u"), {"u": sa_username}
                ).scalar()
                if not exists:
                    c.execute(text(
                        "INSERT INTO users (boutique_id, username, password_hash, role, role_id, active, created_at) "
                        "VALUES (NULL, :u, :h, 'superadmin', NULL, :a, NOW())"
                    ), {"u": sa_username, "h": sa_hash, "a": int(sa_active)})
                    print(f"Migrated superadmin '{sa_username}' into users table")
                else:
                    # Update role to superadmin if already exists
                    c.execute(text(
                        "UPDATE users SET role='superadmin', boutique_id=NULL, role_id=NULL WHERE id=:id"
                    ), {"id": exists})
                    print(f"Updated existing user '{sa_username}' to superadmin role")

        # 10d. Drop the old per-boutique unique key on username, replace with global unique.
        idx_names = {r[2] for r in c.execute(text("SHOW INDEX FROM users")).fetchall()}
        if "uq_user_boutique_username" in idx_names:
            try:
                c.execute(text("ALTER TABLE users DROP INDEX uq_user_boutique_username"))
                print("Dropped uq_user_boutique_username")
            except Exception as e:
                print(f"Could not drop uq_user_boutique_username: {e}")
        if "username" not in idx_names:
            try:
                c.execute(text("ALTER TABLE users ADD UNIQUE KEY username (username)"))
                print("Added global unique index on users.username")
            except Exception as e:
                print(f"Could not add users.username unique: {e}")

        # 11. Seed roles table per boutique if not already done.
        all_bids = [r[0] for r in c.execute(text("SELECT id FROM boutiques")).fetchall()]
        for bid in all_bids:
            for rname in ("admin", "manager"):
                c.execute(text(
                    "INSERT IGNORE INTO roles (boutique_id, name) VALUES (:b, :n)"
                ), {"b": bid, "n": rname})
        print(f"Seeded roles for {len(all_bids)} boutique(s)")

        # 12. Back-fill role_id for existing users whose role_id is NULL.
        null_role_users = c.execute(text(
            "SELECT id, boutique_id, role FROM users WHERE role_id IS NULL"
        )).fetchall()
        for uid, bid, role_name in null_role_users:
            role_row = c.execute(text(
                "SELECT id FROM roles WHERE boutique_id = :b AND name = :n"
            ), {"b": bid, "n": role_name or "manager"}).first()
            if role_row:
                c.execute(text("UPDATE users SET role_id = :r WHERE id = :u"), {"r": role_row[0], "u": uid})
        if null_role_users:
            print(f"Back-filled role_id for {len(null_role_users)} user(s)")

        # 13. Seed superadmin account into the users table if none exists.
        sa_count = c.execute(text("SELECT COUNT(*) FROM users WHERE role = 'superadmin'")).scalar()
        if not sa_count:
            sa_user = os.getenv("SUPERADMIN_USERNAME", "superadmin")
            sa_pass = os.getenv("SUPERADMIN_PASSWORD", "")
            if sa_user and sa_pass:
                salt = __import__("os").urandom(16).hex()
                sa_hash = salt + "$" + hashlib.pbkdf2_hmac("sha256", sa_pass.encode(), salt.encode(), 200_000).hex()
                c.execute(text(
                    "INSERT INTO users (boutique_id, username, password_hash, role, role_id, active, created_at) "
                    "VALUES (NULL, :u, :h, 'superadmin', NULL, 1, NOW())"
                ), {"u": sa_user, "h": sa_hash})
                print(f"Created superadmin user '{sa_user}' in users table")
            else:
                print("SUPERADMIN_PASSWORD not set — skipping superadmin seed")

    final_tables = set(inspect(engine).get_table_names())
    print(f"\nAll tables: {sorted(final_tables)}")
    with engine.connect() as c:
        boutiques   = c.execute(text("SELECT COUNT(*) FROM boutiques")).scalar()
        users       = c.execute(text("SELECT COUNT(*) FROM users")).scalar()
        cats        = c.execute(text("SELECT COUNT(*) FROM categories")).scalar()
        roles       = c.execute(text("SELECT COUNT(*) FROM roles")).scalar()
        superadmins = c.execute(text("SELECT COUNT(*) FROM users WHERE role='superadmin'")).scalar()
    host_hint = DATABASE_URL.split("@")[-1].split("/")[0]
    print(f"Applied schema to {host_hint} (ssl={DB_SSL})")
    print(f"boutiques={boutiques}  users={users} (incl. {superadmins} superadmin)  categories={cats}  roles={roles}")
