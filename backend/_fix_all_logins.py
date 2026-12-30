"""
Fix all login issues on the hosted database:
1. Show every user with active status
2. Re-enable any disabled user
3. Verify every user's hash is valid (rehash if corrupted)
4. Show what password each seed account uses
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


def verify(stored, pw):
    if SEP not in stored:
        return False
    salt = stored.split(SEP)[0]
    return _hmac.compare_digest(stored, hash_pw(pw, salt))


with Session.begin() as s:
    users = s.query(User).all()
    print(f"Users on hosted DB: {len(users)}\n")

    fixed = []
    for u in users:
        hash_valid = SEP in u.password_hash and len(u.password_hash) == 97
        print(f"  {u.id}: {u.username!r:20} role={u.role:12} active={u.active} hash_valid={hash_valid}")

        # Re-enable all users (never block access due to accidental disable)
        if not u.active:
            u.active = True
            fixed.append(f"{u.username} re-enabled")
            print(f"    -> RE-ENABLED")

        # Fix corrupted hash
        if not hash_valid:
            if u.username == ADMIN_USERNAME:
                u.password_hash = hash_pw(ADMIN_PASSWORD)
            elif u.username == MANAGER_USERNAME:
                u.password_hash = hash_pw(MANAGER_PASSWORD)
            elif u.username == "superadmin":
                u.password_hash = hash_pw("SuperAdmin@2026")
            else:
                # Reset to a known temporary password, user must change it
                tmp = "Change@Me123"
                u.password_hash = hash_pw(tmp)
                fixed.append(f"{u.username} reset to '{tmp}'")
                print(f"    -> HASH RESET to '{tmp}'")

    print()
    if fixed:
        print("Changes made:", fixed)
    else:
        print("No changes needed.")

    print("\nFinal state:")
    for u in s.query(User).order_by(User.id).all():
        print(f"  {u.id}: {u.username!r:20} role={u.role:12} active={u.active}")
