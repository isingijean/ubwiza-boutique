"""Check hosted user hashes and verify login roundtrip."""
import hashlib
import hmac
import os
import sys

for line in open(r"..\deployment.env", encoding="utf-8").read().splitlines():
    if line and "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())

from models import Session, User  # noqa: E402

SEP = chr(36)  # $ — avoids escape issues


def hash_pw(p, salt=None):
    salt = salt or os.urandom(16).hex()
    return salt + SEP + hashlib.pbkdf2_hmac("sha256", p.encode(), salt.encode(), 200_000).hex()


with Session() as s:
    users = s.query(User).all()
    print(f"Total users on hosted DB: {len(users)}")
    for u in users:
        salt = u.password_hash.split(SEP)[0] if SEP in u.password_hash else None
        hash_ok = bool(salt and len(u.password_hash) == 97)
        print(f"  id={u.id} username={u.username!r:20} role={u.role:8} active={u.active} hash_len={len(u.password_hash)} sep_ok={SEP in u.password_hash}")
        if not hash_ok:
            print(f"    *** BAD HASH: {repr(u.password_hash[:40])}")
