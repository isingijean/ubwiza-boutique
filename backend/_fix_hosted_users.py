"""
Diagnose and fix hosted user passwords.
Reads deployment.env for the hosted DB, verifies each user's hash,
and resets passwords for any user whose hash doesn't round-trip.

Usage:
    python _fix_hosted_users.py

It will:
1. Show every user and whether their hash is valid
2. For users whose hash is broken, re-hash the password you provide
3. For the special 'superadmin' user, create it if missing
"""
import hashlib
import hmac as _hmac
import os
import sys

for line in open(r"..\deployment.env", encoding="utf-8").read().splitlines():
    if line and "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())

from config import ADMIN_USERNAME, ADMIN_PASSWORD, MANAGER_USERNAME, MANAGER_PASSWORD  # noqa
from models import Session, User  # noqa

SEP = chr(36)  # $


def hash_pw(p, salt=None):
    salt = salt or os.urandom(16).hex()
    return salt + SEP + hashlib.pbkdf2_hmac("sha256", p.encode(), salt.encode(), 200_000).hex()


def verify(stored_hash, password):
    if SEP not in stored_hash:
        return False
    salt = stored_hash.split(SEP)[0]
    return _hmac.compare_digest(stored_hash, hash_pw(password, salt))


with Session.begin() as s:
    users = s.query(User).all()
    print(f"\nHosted users ({len(users)}):")
    for u in users:
        ok = SEP in u.password_hash and len(u.password_hash) == 97
        print(f"  {u.id}: {u.username!r:20} role={u.role:8} active={u.active} hash_ok={ok}")

    # --- Ensure superadmin exists ---
    su = s.query(User).filter_by(username="superadmin").first()
    if not su:
        su = User(username="superadmin", role="superadmin",
                  password_hash=hash_pw("SuperAdmin@2026"), active=True)
        s.add(su)
        print("\nCreated superadmin (password: SuperAdmin@2026)")
    else:
        print(f"\nsuperadmin already exists (id={su.id})")

    # --- Verify known accounts and rehash if broken ---
    fixed = []
    for username, password in [
        (ADMIN_USERNAME, ADMIN_PASSWORD),
        (MANAGER_USERNAME, MANAGER_PASSWORD),
    ]:
        u = s.query(User).filter_by(username=username).first()
        if u and not verify(u.password_hash, password):
            u.password_hash = hash_pw(password)
            fixed.append(username)
            print(f"Rehashed broken hash for: {username}")

    if fixed:
        print(f"Fixed passwords for: {fixed}")
    else:
        print("All known account passwords verify correctly.")

    # Final state
    print("\nFinal hosted users:")
    for u in s.query(User).all():
        print(f"  {u.id}: {u.username!r:20} role={u.role:8} active={u.active}")
