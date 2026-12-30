import base64, hashlib, hmac, io, os, re, smtplib, time, uuid
from datetime import datetime
from email.message import EmailMessage
from pathlib import Path
from sqlalchemy.exc import IntegrityError
from fastapi import FastAPI, Depends, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table as PDFTable,
    TableStyle as PDFTableStyle,
    PageBreak,
)
from reportlab.lib.utils import ImageReader
from config import (
    SECRET, CORS_ORIGINS, SMTP_HOST, SMTP_PORT, SMTP_USERNAME,
    SMTP_PASSWORD, SMTP_FROM, SMTP_DEFAULT_TO, SMTP_USE_TLS, SMTP_TIMEOUT,
    APP_NAME, UPLOAD_DIR, RESEND_API_KEY, SUPERADMIN_SECRET,
    SUPERADMIN_USERNAME, SUPERADMIN_PASSWORD,
)
from models import *
app = FastAPI(title=APP_NAME)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.onrender\.com",
    allow_methods=["*"],
    allow_headers=["*"],
)
UPLOAD_PATH = Path(UPLOAD_DIR)
UPLOAD_PATH.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_PATH)))

LOGO_PATH = Path(__file__).with_name("logo.png")

@app.get("/logo.png")
def logo():
    if not LOGO_PATH.exists():
        raise HTTPException(404, "Logo not found")
    return FileResponse(LOGO_PATH, media_type="image/png")

def fail(msg, code=400): raise HTTPException(code, msg)
def hash_pw(p, salt=None):
    salt = salt or os.urandom(16).hex()
    return salt + "$" + hashlib.pbkdf2_hmac("sha256", p.encode(), salt.encode(), 200_000).hex()
def sign(s): return hmac.new(SECRET.encode(), s.encode(), "sha256").hexdigest()
def db():
    with Session() as s:
        yield s
        s.commit()

@app.on_event("startup")
def initialize_database():
    try:
        Base.metadata.create_all(engine)
        seed_defaults()
    except Exception as error:
        print(f"Database startup initialization failed: {type(error).__name__}", flush=True)

def seed_defaults():
    """Seed the first boutique + its admin/manager, and the global superadmin,
    only on a completely empty database."""
    with Session.begin() as s:
        # Seed platform superadmin into the users table (boutique_id=NULL).
        if not s.query(User).filter_by(role="superadmin").count():
            if SUPERADMIN_USERNAME and SUPERADMIN_PASSWORD:
                s.add(User(boutique_id=None, username=SUPERADMIN_USERNAME,
                           role="superadmin", role_id=None,
                           password_hash=hash_pw(SUPERADMIN_PASSWORD)))
        if s.query(Boutique).count():
            return  # boutiques already exist; don't overwrite tenant data
        slug = re.sub(r"[^a-z0-9]+", "-", APP_NAME.lower()).strip("-") or "ubwiza"
        b = Boutique(name=APP_NAME, slug=slug, owner_email="")
        s.add(b); s.flush()
        admin_role   = Role(boutique_id=b.id, name="admin")
        manager_role = Role(boutique_id=b.id, name="manager")
        s.add_all([admin_role, manager_role]); s.flush()
        s.add_all([Category(name=n, boutique_id=b.id) for n in DEFAULT_CATEGORIES])
        from config import ADMIN_USERNAME, ADMIN_PASSWORD, MANAGER_USERNAME, MANAGER_PASSWORD
        s.add_all([
            User(boutique_id=b.id, username=ADMIN_USERNAME,   role="admin",
                 role_id=admin_role.id,   password_hash=hash_pw(ADMIN_PASSWORD)),
            User(boutique_id=b.id, username=MANAGER_USERNAME, role="manager",
                 role_id=manager_role.id, password_hash=hash_pw(MANAGER_PASSWORD)),
        ])

@app.get("/api/health")
def health():
    try:
        with Session() as s:
            return {
                "database": "ok",
                "boutiques": s.query(Boutique).count(),
                "users": s.query(User).count(),
            }
    except Exception as error:
        raise HTTPException(503, f"Database unavailable: {type(error).__name__}")

def user(authorization: str = Header(""), s=Depends(db, scope="function")):
    """Verify the bearer token and return the User ORM row for any role."""
    try:
        uid, exp, sig = authorization.removeprefix("Bearer ").split(".")
        assert hmac.compare_digest(sig, sign(f"{uid}.{exp}")) and int(exp) > time.time()
        u = s.get(User, int(uid)); assert u and u.active
        return u
    except Exception: fail("Please sign in", 401)

def admin(u=Depends(user)):
    if u.role not in ("admin", "superadmin"): fail("Admin only", 403)
    return u

def superadmin_required(u=Depends(user)):
    if u.role != "superadmin": fail("Superadmin only", 403)
    return u

# ---------------------------------------------------------------------------
# Boutique registration (create a new tenant)
# ---------------------------------------------------------------------------
def _slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")

@app.post("/api/register")
def register_boutique(b: dict, s=Depends(db, scope="function")):
    """
    Create a new boutique plus its first admin account.
    Protected by SUPERADMIN_SECRET so random users can't sign up.
    Set SUPERADMIN_SECRET="" in .env to disable self-registration entirely.
    """
    if not SUPERADMIN_SECRET:
        fail("Self-registration is disabled on this server", 403)
    if b.get("superadminSecret") != SUPERADMIN_SECRET:
        fail("Invalid registration secret", 403)
    bname = (b.get("boutiqueName") or "").strip()
    if not bname: fail("Boutique name required")
    uname = (b.get("username") or "").strip()
    pw    = b.get("password", "")
    email = (b.get("email") or "").strip()
    if not uname: fail("Username required")
    if not pw or len(pw) < 8: fail("Password must be at least 8 characters")
    slug = _slugify(bname) or uuid.uuid4().hex[:8]
    # make slug unique
    base_slug, counter = slug, 1
    while s.query(Boutique).filter_by(slug=slug).first():
        slug = f"{base_slug}-{counter}"; counter += 1
    if s.query(Boutique).filter_by(name=bname).first():
        fail("A boutique with that name already exists")
    bout = Boutique(name=bname, slug=slug, owner_email=email)
    s.add(bout); s.flush()
    s.add_all([Category(name=n, boutique_id=bout.id) for n in DEFAULT_CATEGORIES])
    admin_role   = Role(boutique_id=bout.id, name="admin")
    manager_role = Role(boutique_id=bout.id, name="manager")
    s.add_all([admin_role, manager_role]); s.flush()
    s.add(User(boutique_id=bout.id, username=uname, role="admin", role_id=admin_role.id, password_hash=hash_pw(pw)))
    return {"boutiqueName": bname, "slug": slug, "username": uname}

@app.post("/api/login")
def login(b: dict, s=Depends(db, scope="function")):
    """
    Single login endpoint for all users — boutique admins, managers, AND superadmin.
    Superadmin has no boutique; everyone else must belong to an active boutique.
    """
    username = (b.get("username") or "").strip()
    password = b.get("password", "")
    # Optional: narrow to a specific boutique when usernames are shared across tenants.
    slug = (b.get("boutiqueSlug") or "").strip()

    q = s.query(User).filter_by(username=username, active=True)
    if slug:
        bout = s.query(Boutique).filter_by(slug=slug, active=True).first()
        if not bout: fail("Boutique not found", 404)
        q = q.filter_by(boutique_id=bout.id)
    u = q.first()
    if not u or not hmac.compare_digest(u.password_hash, hash_pw(password, u.password_hash.split("$")[0])):
        fail("Wrong username or password", 401)
    # For non-superadmin users, verify their boutique is active.
    if u.role != "superadmin":
        bout = s.get(Boutique, u.boutique_id)
        if not bout or not bout.active:
            fail("This boutique is currently inactive", 403)
        boutique_name = bout.name
        boutique_slug = bout.slug
    else:
        boutique_name = ""
        boutique_slug = ""
    t = f"{u.id}.{int(time.time()) + 43200}"
    return {
        "token": f"{t}.{sign(t)}",
        "username": u.username,
        "role": u.role,
        "roleId": u.role_id,
        "boutiqueName": boutique_name,
        "boutiqueSlug": boutique_slug,
    }

@app.get("/api/roles")
def list_roles(s=Depends(db, scope="function"), u=Depends(user)):
    """Return the roles defined for this boutique (not applicable to superadmin)."""
    if not u.boutique_id: fail("Superadmin is not scoped to a boutique", 400)
    return [{"id": r.id, "name": r.name}
            for r in s.query(Role).filter_by(boutique_id=u.boutique_id).order_by(Role.name)]

# ---------------------------------------------------------------------------
# Profile — any authenticated user can view & change their own password
# ---------------------------------------------------------------------------
@app.get("/api/profile")
def get_profile(s=Depends(db, scope="function"), u=Depends(user)):
    """Return the current user's public profile info."""
    bout = s.get(Boutique, u.boutique_id) if u.boutique_id else None
    return {
        "id": u.id,
        "username": u.username,
        "role": u.role,
        "boutiqueName": bout.name if bout else "",
        "boutiqueSlug": bout.slug if bout else "",
        "createdAt": u.created_at,
    }

@app.put("/api/profile/password")
def change_password(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    """Change the signed-in user's password.  Requires the current password."""
    current = b.get("currentPassword", "")
    new_pw  = b.get("newPassword", "")
    if not current: fail("Current password is required")
    if not new_pw or len(new_pw) < 8: fail("New password must be at least 8 characters")
    if not hmac.compare_digest(u.password_hash, hash_pw(current, u.password_hash.split("$")[0])):
        fail("Current password is incorrect", 401)
    if current == new_pw: fail("New password must differ from the current one")
    # Reload with FOR UPDATE to prevent concurrent writes
    locked = s.query(User).filter_by(id=u.id).with_for_update().first()
    locked.password_hash = hash_pw(new_pw)
    return {"message": "Password changed successfully"}

@app.get("/api/users")
def users(s=Depends(db, scope="function"), u=Depends(admin)):
    """Return only manager accounts in this boutique (admins manage their own managers)."""
    if not u.boutique_id: fail("Use /api/superadmin/boutiques to manage boutiques", 400)
    return [
        {"id": x.id, "username": x.username, "role": x.role, "roleId": x.role_id, "active": x.active}
        for x in s.query(User).filter(
            User.boutique_id == u.boutique_id,
            User.role == "manager",
        ).order_by(User.username)
    ]

@app.post("/api/users")
def save_user(b: dict, s=Depends(db, scope="function"), me=Depends(admin)):
    """
    Boutique admins can only create/edit managers, never other admins.
    Superadmin (boutique_id=None) is blocked here — handled via /api/superadmin/*.
    """
    if not me.boutique_id: fail("Use superadmin routes to manage boutiques", 400)
    name, pw = b.get("username", "").strip(), b.get("password", "")
    if not name: fail("Username is required")
    if pw and len(pw) < 8: fail("Password must be at least 8 characters")

    # Admins can only save managers, never promote to admin
    requested_role = (b.get("role") or "manager").strip().lower()
    if requested_role not in ("manager",):
        fail("Boutique admins can only create or edit manager accounts", 403)

    u = s.query(User).filter_by(boutique_id=me.boutique_id, username=name).first()
    if not u and not pw:
        fail("Password is required when creating a new account")

    # Prevent editing an existing admin's account through this endpoint
    if u and u.role == "admin":
        fail("Admin accounts cannot be edited here", 403)

    if not u:
        u = User(boutique_id=me.boutique_id, username=name)
        s.add(u)

    role_row = s.query(Role).filter_by(boutique_id=me.boutique_id, name="manager").first()
    u.role    = "manager"
    u.role_id = role_row.id if role_row else None
    u.active  = bool(b.get("active", True))
    if pw:
        u.password_hash = hash_pw(pw)
    return {}

@app.delete("/api/users/{id}")
def delete_user(id: int, s=Depends(db, scope="function"), me=Depends(admin)):
    """Delete a manager account.  Admins and the caller themselves are protected."""
    if not me.boutique_id: fail("Use superadmin routes", 400)
    target = s.query(User).filter_by(boutique_id=me.boutique_id, id=id).first()
    if not target: fail("User not found", 404)
    if target.role == "admin": fail("Admin accounts cannot be deleted here", 403)
    if target.id == me.id: fail("You cannot delete your own account")
    s.delete(target)
    return {}

# ---------------------------------------------------------------------------
# SuperAdmin routes — platform-level management; uses the unified token
# ---------------------------------------------------------------------------
@app.get("/api/superadmin/boutiques")
def superadmin_boutiques(s=Depends(db, scope="function"), _=Depends(superadmin_required)):
    """List all registered boutiques with their user counts."""
    result = []
    for b in s.query(Boutique).order_by(Boutique.created_at.desc()):
        user_count = s.query(User).filter_by(boutique_id=b.id).count()
        result.append({
            "id": b.id, "name": b.name, "slug": b.slug,
            "ownerEmail": b.owner_email, "active": b.active,
            "userCount": user_count, "createdAt": b.created_at,
        })
    return result

@app.post("/api/superadmin/boutiques/{id}/toggle")
def superadmin_toggle_boutique(id: int, s=Depends(db, scope="function"), _=Depends(superadmin_required)):
    """Enable or disable a boutique (blocks all logins from that tenant)."""
    b = s.get(Boutique, id) or fail("Boutique not found", 404)
    b.active = not b.active
    return {"id": b.id, "name": b.name, "active": b.active}

@app.post("/api/superadmin/register")
def superadmin_register_boutique(b: dict, s=Depends(db, scope="function"), _=Depends(superadmin_required)):
    """Create a boutique directly — authenticated by superadmin token, no secret needed."""
    bname = (b.get("boutiqueName") or "").strip()
    if not bname: fail("Boutique name required")
    uname = (b.get("username") or "").strip()
    pw    = b.get("password", "")
    email = (b.get("email") or "").strip()
    if not uname: fail("Username required")
    if not pw or len(pw) < 8: fail("Password must be at least 8 characters")
    slug = _slugify(bname) or uuid.uuid4().hex[:8]
    base_slug, counter = slug, 1
    while s.query(Boutique).filter_by(slug=slug).first():
        slug = f"{base_slug}-{counter}"; counter += 1
    if s.query(Boutique).filter_by(name=bname).first(): fail("Boutique name already taken")
    bout = Boutique(name=bname, slug=slug, owner_email=email)
    s.add(bout); s.flush()
    s.add_all([Category(name=n, boutique_id=bout.id) for n in DEFAULT_CATEGORIES])
    admin_role   = Role(boutique_id=bout.id, name="admin")
    manager_role = Role(boutique_id=bout.id, name="manager")
    s.add_all([admin_role, manager_role]); s.flush()
    s.add(User(boutique_id=bout.id, username=uname, role="admin",
               role_id=admin_role.id, password_hash=hash_pw(pw)))
    return {"boutiqueName": bname, "slug": slug, "username": uname}

def camel(k): return re.sub(r"_(\w)", lambda m: m[1].upper(), k)
def row(o): return {camel(c.name): getattr(o, c.name) for c in o.__table__.columns}
def image(v):
    m = re.match(r"data:image/(jpeg|png|webp);base64,(.+)", v or "")
    if not m: return v or ""
    data = base64.b64decode(m[2])
    if len(data) > 2_000_000: fail("Image too large")
    path = UPLOAD_PATH / f"{uuid.uuid4().hex}.{m[1]}"
    with path.open("wb") as f: f.write(data)
    return f"/uploads/{path.name}"
def num(v, low=0):
    try: n = int(float(v or 0))
    except ValueError: fail("Invalid number")
    if n < low: fail(f"Number must be at least {low}")
    return n
def get(s, model, id, bid=None):
    q = s.query(model).filter_by(id=id)
    if bid is not None: q = q.filter_by(boutique_id=bid)
    return q.with_for_update().first() or fail("Not found", 404)
def move(s, u, p, qty, kind, note):
    if p.stock_quantity + qty < 0: fail(f"Not enough stock for {p.name}")
    p.stock_quantity += qty
    s.add(Movement(boutique_id=u.boutique_id, product_id=p.id, change_amount=qty, movement_type=kind, note=note[:255], user_id=u.id))
def create(s, u, b, qty, note):
    bid = u.boutique_id
    sku = (b.get("sku") or "").strip() or f"{b.get('category','ITM')[:3].upper()}-{uuid.uuid4().hex[:6].upper()}"
    if s.query(Product).filter_by(boutique_id=bid, sku=sku).first(): fail("SKU already exists")
    p = Product(boutique_id=bid, sku=sku, stock_quantity=0, image_url=image(b.get("imageUrl")),
        **{k: b.get(k) or "" for k in ("name","category","size","color")},
        cost_price=num(b.get("costPrice")), selling_price=num(b.get("sellingPrice")), low_stock_threshold=num(b.get("lowStockThreshold", 2)))
    s.add(p); s.flush()
    if qty: move(s, u, p, qty, "NEW", note)
    return p

@app.get("/api/state")
def state(s=Depends(db, scope="function"), u=Depends(user)):
    if not u.boutique_id: fail("Superadmin has no boutique — use /api/superadmin/boutiques", 400)
    bid = u.boutique_id
    now = datetime.now()
    bout = s.get(Boutique, bid)
    prods = {p.id: p for p in s.query(Product).filter_by(boutique_id=bid).order_by(Product.id.desc())}
    items, sold, last = {}, {}, {}
    txns = s.query(Transaction).filter_by(boutique_id=bid).order_by(Transaction.id.desc()).all()
    if u.role != "admin":
        txns = [t for t in txns if t.user_id == u.id]
    dates = {t.id: t.created_at for t in txns}
    for i in s.query(Item).join(Transaction, Item.transaction_id == Transaction.id).filter(Transaction.boutique_id == bid):
        if i.transaction_id not in dates:
            continue
        p, d = prods[i.product_id], dates[i.transaction_id]
        items.setdefault(i.transaction_id, []).append({"productId": p.id, "name": p.name, "imageUrl": p.image_url,
            "qty": i.quantity, "price": i.unit_price_at_sale, "originalPrice": i.original_price})
        last[p.id] = max(d, last.get(p.id, d))
        if (now - d).days < 14: sold[p.id] = sold.get(p.id, 0) + i.quantity
    def product_row(p):
        data = row(p)
        if u.role != "admin":
            data.pop("costPrice", None)
        return data
    result = {
        "role": u.role,
        "boutiqueName": bout.name if bout else "",
        "boutiqueSlug": bout.slug if bout else "",
        "categories": [{"id": c.id, "name": c.name} for c in s.query(Category).filter_by(boutique_id=bid).order_by(Category.name)],
        "products": [{**product_row(p), "salesVelocity": sold.get(p.id, 0) / 14,
            "daysSinceLastSale": (now - last.get(p.id, p.created_at)).days} for p in prods.values()],
        "transactions": [{"id": t.receipt_code, "date": t.created_at, "items": items.get(t.id, []), "subtotal": t.subtotal,
            "discount": t.discount, "total": t.total_amount, "paymentMethod": t.payment_method} for t in txns],
        "requests": [{**row(r), "count": r.request_count} for r in s.query(Request).filter_by(boutique_id=bid).order_by(Request.request_count.desc())],
        "marketList": [row(m) for m in s.query(Market).filter_by(boutique_id=bid).order_by(Market.id.desc())]}
    rows = result["marketList"]
    result["marketSummary"] = {
        "proposedCount": sum(1 for m in rows if m["status"] == "PROPOSED"),
        "proposedCost": sum(m["plannedQty"] * (m.get("plannedCost") or 0) for m in rows if m["status"] == "PROPOSED"),
        "approvedBudget": sum(m["plannedQty"] * (m.get("plannedCost") or 0) for m in rows if m["status"] in ("APPROVED", "PURCHASED", "MISSED", "RESTOCKED")),
        "actualSpend": sum(m["actualQty"] * (m.get("unitCost") or 0) for m in rows if m["status"] in ("PURCHASED", "RESTOCKED")),
        "missedCount": sum(1 for m in rows if m["status"] == "MISSED"),
    }
    if u.role == "admin":
        result["movements"] = [{**row(m), "type": m.movement_type, "productName": prods[m.product_id].name,
            "productImage": prods[m.product_id].image_url} for m in s.query(Movement).filter_by(boutique_id=bid).order_by(Movement.id.desc())]
    return result

def _apply_product_update(s, p, b, bid=None):
    """Shared field-update logic for PUT /api/products/{id} and the sync queue."""
    name = (b.get("name") or p.name).strip()
    if not name: fail("Name required")
    sku = (b.get("sku") or "").strip() or p.sku
    clash_q = s.query(Product).filter(Product.sku == sku, Product.id != p.id)
    if bid: clash_q = clash_q.filter_by(boutique_id=bid)
    if clash_q.first(): fail("SKU already exists")
    p.name, p.sku = name, sku
    for field, key in (("category", "category"), ("size", "size"), ("color", "color")):
        setattr(p, field, (b.get(key) or "") or getattr(p, field))
    if "costPrice" in b: p.cost_price = num(b.get("costPrice"))
    if "sellingPrice" in b: p.selling_price = num(b.get("sellingPrice"))
    if "lowStockThreshold" in b: p.low_stock_threshold = num(b.get("lowStockThreshold"), 1)
    if b.get("imageUrl"): p.image_url = image(b.get("imageUrl"))

@app.post("/api/products")
def add_product(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    if not b.get("name", "").strip(): fail("Name required")
    create(s, u, b, num(b.get("stockQuantity")), "Initial product registration"); return {}
@app.put("/api/products/{id}")
def update_product(id: int, b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    _apply_product_update(s, get(s, Product, id, u.boutique_id), b, u.boutique_id)
    return {}
@app.delete("/api/products/{id}")
def delete_product(id: int, s=Depends(db, scope="function"), u=Depends(admin)):
    p = get(s, Product, id, u.boutique_id)
    for model, label in ((Item, "sales"), (Movement, "stock history"), (Market, "market list entries")):
        if s.query(model).filter_by(product_id=p.id).first(): fail(f"Product has {label} and cannot be deleted")
    s.delete(p); return {}
@app.post("/api/products/{id}/stock")
def stock(id: int, b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    kind, qty = b.get("type"), num(b.get("qty"), 1)
    if kind not in ("RESTOCK", "RETURN", "DAMAGE"): fail("Invalid type")
    move(s, u, get(s, Product, id, u.boutique_id), -qty if kind == "DAMAGE" else qty, kind, b.get("note") or kind.title()); return {}
def _record_sale(s, u, b):
    """Create a transaction plus its items and stock movements."""
    if not b.get("items"): fail("Cart is empty")
    t = Transaction(boutique_id=u.boutique_id, receipt_code="TXN-" + uuid.uuid4().hex[:8].upper(),
                    payment_method=b.get("paymentMethod", "Cash"), user_id=u.id)
    s.add(t); s.flush(); sub = 0
    for c in sorted(b["items"], key=lambda c: c["productId"]):
        p, q, price = get(s, Product, c["productId"], u.boutique_id), num(c["qty"], 1), num(c["unitPrice"])
        s.add(Item(transaction_id=t.id, product_id=p.id, quantity=q, original_price=p.selling_price, unit_price_at_sale=price))
        move(s, u, p, -q, "SALE", f"Receipt {t.receipt_code}"); sub += q * price
    t.subtotal, t.discount = sub, min(num(b.get("discount")), sub)
    t.total_amount = sub - t.discount
    return t

@app.post("/api/sales")
def sale(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    t = _record_sale(s, u, b)
    return {"code": t.receipt_code, "total": t.total_amount}

SYNC_ACTIONS = ("CREATE_SALE", "ADJUST_STOCK", "CREATE_PRODUCT", "UPDATE_PRODUCT")

def _sync_product_id(temp_ids, raw):
    """Resolve a product reference that may point at a temporary (negative)
    client id for a product created earlier in the same sync batch."""
    try: pid = int(raw)
    except (TypeError, ValueError): fail("Invalid product reference")
    return temp_ids.get(pid, pid)

def _apply_sync_operation(s, u, action, p, temp_ids):
    bid = u.boutique_id
    if action == "CREATE_SALE":
        body = {**p, "items": [{**c, "productId": _sync_product_id(temp_ids, c.get("productId"))}
                               for c in p.get("items", [])]}
        return {"receiptCode": _record_sale(s, u, body).receipt_code}
    if action == "CREATE_PRODUCT":
        if not (p.get("name") or "").strip(): fail("Name required")
        created = create(s, u, p, num(p.get("stockQuantity")), "Initial product registration")
        if p.get("clientId") is not None: temp_ids[_sync_product_id(temp_ids, p.get("clientId"))] = created.id
        return {"productId": created.id}
    if action == "UPDATE_PRODUCT":
        if u.role != "admin": fail("Admin only", 403)
        _apply_product_update(s, get(s, Product, _sync_product_id(temp_ids, p.get("id") or p.get("productId")), bid), p, bid)
        return {}
    if action == "ADJUST_STOCK":
        if u.role != "admin": fail("Admin only", 403)
        kind, qty = p.get("type"), num(p.get("qty"), 1)
        if kind not in ("RESTOCK", "RETURN", "DAMAGE"): fail("Invalid type")
        target = get(s, Product, _sync_product_id(temp_ids, p.get("id") or p.get("productId")), bid)
        move(s, u, target, -qty if kind == "DAMAGE" else qty, kind, p.get("note") or kind.title())
        return {}
    fail(f"Unsupported sync action: {action}")

@app.post("/api/sync")
def sync(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    raw = b.get("operations")
    if not isinstance(raw, list): fail("operations must be a list")
    ops = sorted((o for o in raw if isinstance(o, dict)), key=lambda o: o.get("timestamp") or 0)
    known = {k.idempotency_key for k in s.query(SyncKey).filter_by(boutique_id=u.boutique_id)}
    synced, skipped, failed, temp_ids = [], [], [], {}
    for o in ops:
        key, action, payload = (o.get("idempotencyKey") or "").strip(), o.get("actionType"), o.get("payload") or {}
        if not key or action not in SYNC_ACTIONS:
            failed.append({"idempotencyKey": key or "?", "error": "Malformed sync operation"}); continue
        if key in known:
            skipped.append(key); continue
        try:
            with s.begin_nested():
                result = _apply_sync_operation(s, u, action, payload, temp_ids)
                s.add(SyncKey(idempotency_key=key, action_type=action, boutique_id=u.boutique_id, user_id=u.id))
                s.flush()
            known.add(key)
            synced.append({"idempotencyKey": key, **(result or {})})
        except HTTPException as e:
            failed.append({"idempotencyKey": key, "error": str(e.detail)}); continue
        except IntegrityError:
            skipped.append(key); continue
    catalog = []
    for p in s.query(Product).filter_by(boutique_id=u.boutique_id).order_by(Product.id.desc()):
        data = row(p)
        if u.role != "admin": data.pop("costPrice", None)
        catalog.append(data)
    return {"synced": synced, "skipped": skipped, "failed": failed, "products": catalog}

@app.post("/api/requests")
def add_request(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    s.add(Request(boutique_id=u.boutique_id, **{k: b.get(k) or "" for k in ("name","category","variant","note")}, image_url=image(b.get("imageUrl")))); return {}
@app.post("/api/requests/{id}/{action}")
def act_request(id: int, action: str, s=Depends(db, scope="function"), u=Depends(user)):
    r = get(s, Request, id, u.boutique_id)
    if action == "plus":
        r.request_count += 1
        return {}
    if u.role != "admin": fail("Admin only", 403)
    if not r.sent_to_market:
        r.sent_to_market = True
        size, _, color = (r.variant or "").partition("•")
        q = max(2, r.request_count)
        s.add(Market(boutique_id=u.boutique_id, name=r.name, category=r.category, size=size.strip(), color=color.strip(), is_new_item=True,
            planned_qty=q, planned_cost=0, actual_qty=q, image_url=r.image_url, status="PROPOSED", note=f"Customer requests: {r.request_count}"))
    return {}
@app.delete("/api/requests/{id}")
def delete_request(id: int, s=Depends(db, scope="function"), u=Depends(admin)):
    s.delete(get(s, Request, id, u.boutique_id)); return {}

@app.post("/api/market")
def add_market(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    bid = u.boutique_id
    q = num(b.get("plannedQty", 5), 1)
    if b.get("productId"):
        p = get(s, Product, b["productId"], bid)
        if s.query(Market).filter_by(boutique_id=bid, product_id=p.id, status="PROPOSED").first(): fail("Already proposed for the Market List")
        d = {k: getattr(p, k) for k in ("name","category","size","color","selling_price","image_url")}
        d.update(product_id=p.id, planned_cost=p.cost_price, unit_cost=p.cost_price)
    else:
        if not b.get("name", "").strip(): fail("Item name required")
        est = num(b.get("unitCost"))
        d = {k: b.get(k) or "" for k in ("name","category","size","color")}
        d.update(is_new_item=True, planned_cost=est, unit_cost=est, selling_price=num(b.get("sellingPrice")))
    s.add(Market(boutique_id=bid, **d, planned_qty=q, actual_qty=q, status="PROPOSED", note=b.get("note") or "")); return {}

@app.post("/api/market/approve")
def approve(b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    for x in b.get("items", []):
        m = get(s, Market, x.get("id") if isinstance(x, dict) else x, u.boutique_id)
        if m.status != "PROPOSED": continue
        if isinstance(x, dict) and x.get("unitCost") is not None: m.planned_cost = num(x.get("unitCost"))
        if isinstance(x, dict) and x.get("plannedQty") is not None: m.planned_qty = num(x.get("plannedQty"), 1)
        m.status, m.approved_at = "APPROVED", datetime.now()
    return {}
@app.post("/api/market/outcome")
def market_outcome(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    m = get(s, Market, b.get("id"), u.boutique_id)
    if m.status != "APPROVED": fail("Only approved list items can be recorded")
    outcome = b.get("outcome")
    if "actualQty" in b: m.actual_qty = num(b.get("actualQty"), 1)
    if "unitCost" in b: m.unit_cost = num(b.get("unitCost"))
    if outcome == "bought": m.status = "PURCHASED"
    elif outcome == "missed": m.status = "MISSED"
    else: fail("Outcome must be 'bought' or 'missed'")
    if b.get("note"): m.note = (b.get("note") or "")[:255]
    return {}
@app.post("/api/market/offlist")
def market_offlist(b: dict, s=Depends(db, scope="function"), u=Depends(user)):
    bid = u.boutique_id
    if b.get("productId"):
        p = get(s, Product, b["productId"], bid)
        d = {k: getattr(p, k) for k in ("name","category","size","color","image_url")}
        d.update(product_id=p.id, selling_price=p.selling_price)
    else:
        if not b.get("name", "").strip(): fail("Item name required")
        d = {k: b.get(k) or "" for k in ("name","category","size","color")}
        d.update(is_new_item=True, selling_price=num(b.get("sellingPrice")))
    q, cost = num(b.get("qty"), 1), num(b.get("unitCost"))
    s.add(Market(boutique_id=bid, **d, planned_qty=0, planned_cost=0, actual_qty=q, unit_cost=cost, status="PURCHASED",
        note=(b.get("note") or "Bought at market (not on the list)")[:255])); return {}
@app.post("/api/market/finalize")
def finalize(b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    bid = u.boutique_id
    targets = b.get("items")
    rows = [get(s, Market, x.get("id") if isinstance(x, dict) else x, bid) for x in targets] if targets \
        else s.query(Market).filter_by(boutique_id=bid, status="PURCHASED").all()
    for m in rows:
        if m.status != "PURCHASED": continue
        q, cost = m.actual_qty, m.unit_cost
        if m.product_id:
            p = get(s, Product, m.product_id, bid)
            if cost: p.cost_price = cost
            move(s, u, p, q, "RESTOCK", "Market purchase recorded")
        else:
            create(s, u, {**row(m), "costPrice": cost, "sellingPrice": m.selling_price or round((cost or 0) * 1.5), "lowStockThreshold": 2}, q, "New item from Market List")
        m.status = "RESTOCKED"
    return {}

@app.delete("/api/transactions/{id}")
def delete_transaction(id: str, s=Depends(db, scope="function"), u=Depends(admin)):
    t = s.query(Transaction).filter_by(boutique_id=u.boutique_id, receipt_code=id).first() or fail("Not found", 404)
    for i in s.query(Item).filter_by(transaction_id=t.id).all():
        if s.get(Product, i.product_id):
            move(s, u, s.get(Product, i.product_id), i.quantity, "RETURN", f"Receipt {t.receipt_code} deleted")
        s.delete(i)
    s.delete(t); return {}
@app.delete("/api/market/{id}")
def remove(id: int, s=Depends(db, scope="function"), u=Depends(admin)):
    s.delete(get(s, Market, id, u.boutique_id)); return {}

@app.get("/api/categories")
def list_categories(s=Depends(db, scope="function"), u=Depends(user)):
    return [{"id": c.id, "name": c.name} for c in s.query(Category).filter_by(boutique_id=u.boutique_id).order_by(Category.name)]
@app.post("/api/categories")
def add_category(b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    name = (b.get("name") or "").strip()
    if not name or len(name) > 40: fail("Category name (1-40 characters) required")
    if s.query(Category).filter_by(boutique_id=u.boutique_id, name=name).first(): fail("Category already exists")
    s.add(Category(boutique_id=u.boutique_id, name=name)); return {}
@app.delete("/api/categories/{id}")
def delete_category(id: int, s=Depends(db, scope="function"), u=Depends(admin)):
    bid = u.boutique_id
    c = get(s, Category, id, bid)
    used = s.query(Product).filter_by(boutique_id=bid, category=c.name).first() \
        or s.query(Request).filter_by(boutique_id=bid, category=c.name).first() \
        or s.query(Market).filter_by(boutique_id=bid, category=c.name).first()
    if used: fail("Category is used by existing products, requests, or market items")
    s.delete(c); return {}

def format_rwf(amount):
    return f"{int(amount or 0):,} RWF"

def create_report_pdf(period_label, period, generated_by, txns, items_by_txn, movements, products, low_stock):
    buffer = io.BytesIO()
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="ReportTitle",
        parent=styles["Title"],
        fontSize=22,
        textColor=colors.HexColor("#312E81"),
        alignment=TA_CENTER,
        spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="ReportSubtitle",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#64748B"),
        alignment=TA_CENTER,
        spaceAfter=14,
    ))
    styles.add(ParagraphStyle(
        name="Section",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#312E81"),
        spaceBefore=10,
        spaceAfter=6,
    ))

    def header_footer(canvas, doc):
        canvas.saveState()
        canvas.setFillColor(colors.white)
        canvas.rect(0, A4[1] - 20 * mm, A4[0], 20 * mm, fill=1, stroke=0)
        canvas.setFillColor(colors.HexColor("#312E81"))
        canvas.rect(0, A4[1] - 20 * mm, A4[0], 2 * mm, fill=1, stroke=0)
        try:
            canvas.drawImage(
                ImageReader(str(LOGO_PATH)),
                15 * mm,
                A4[1] - 18 * mm,
                width=58 * mm,
                height=15 * mm,
                preserveAspectRatio=True,
                mask="auto",
            )
        except Exception:
            canvas.setFillColor(colors.HexColor("#312E81"))
            canvas.setFont("Helvetica-Bold", 10)
            canvas.drawString(15 * mm, A4[1] - 10 * mm, APP_NAME.upper())
        canvas.setFillColor(colors.HexColor("#312E81"))
        canvas.setFont("Helvetica", 8)
        canvas.drawRightString(A4[0] - 15 * mm, A4[1] - 10 * mm, f"{period_label.upper()} REPORT")
        canvas.setStrokeColor(colors.HexColor("#CBD5E1"))
        canvas.line(15 * mm, 12 * mm, A4[0] - 15 * mm, 12 * mm)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.setFont("Helvetica", 8)
        canvas.drawString(15 * mm, 7.5 * mm, f"Generated by {generated_by}")
        canvas.drawRightString(A4[0] - 15 * mm, 7.5 * mm, f"Page {doc.page}")
        canvas.restoreState()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=15 * mm,
        leftMargin=15 * mm,
        topMargin=18 * mm,
        bottomMargin=17 * mm,
        title=f"{APP_NAME} {period_label} Report",
    )
    story = [
        Paragraph("Activity Report", styles["ReportTitle"]),
        Paragraph(
            f"{period_label} performance | Generated {datetime.now().strftime('%d %B %Y at %H:%M')}",
            styles["ReportSubtitle"],
        ),
    ]

    revenue = sum(t.total_amount for t in txns)
    items_sold = sum(i.quantity for items in items_by_txn.values() for i in items)
    cost = sum(i.quantity * next(
        (p.cost_price for p in products if p.id == i.product_id),
        int(i.original_price * 0.6),
    ) for items in items_by_txn.values() for i in items)
    profit = revenue - cost

    kpi_data = [
        [Paragraph("REVENUE", styles["Normal"]), Paragraph("PROFIT", styles["Normal"]),
         Paragraph("TRANSACTIONS", styles["Normal"]), Paragraph("ITEMS SOLD", styles["Normal"])],
        [Paragraph(f"<b>{format_rwf(revenue)}</b>", styles["Normal"]),
         Paragraph(f"<b>{format_rwf(profit)}</b>", styles["Normal"]),
         Paragraph(f"<b>{len(txns)}</b>", styles["Normal"]),
         Paragraph(f"<b>{items_sold}</b>", styles["Normal"])],
    ]
    kpi_table = PDFTable(kpi_data, colWidths=[43 * mm, 43 * mm, 43 * mm, 43 * mm])
    kpi_table.setStyle(PDFTableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#64748B")),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E2E8F0")),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
    ]))
    story.extend([kpi_table, Paragraph("Sales & Receipts", styles["Section"])])

    if txns:
        sales_rows = [["Receipt", "Date", "Payment", "Subtotal", "Discount", "Total"]]
        for t in txns:
            sales_rows.append([
                t.receipt_code,
                t.created_at.strftime("%d %b %Y %H:%M"),
                t.payment_method,
                format_rwf(t.subtotal),
                format_rwf(t.discount),
                format_rwf(t.total_amount),
            ])
        sales_table = PDFTable(sales_rows, repeatRows=1, colWidths=[30 * mm, 38 * mm, 25 * mm, 25 * mm, 25 * mm, 29 * mm])
        sales_table.setStyle(PDFTableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312E81")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (3, 1), (-1, -1), "RIGHT"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            ("TOPPADDING", (0, 0), (-1, -1), 5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(sales_table)
    else:
        story.append(Paragraph("No sales recorded in this period.", styles["Normal"]))

    story.append(Paragraph("Items Sold", styles["Section"]))
    sales_by_product = {}
    for transaction_id, items in items_by_txn.items():
        for i in items:
            product = next((p for p in products if p.id == i.product_id), None)
            name = product.name if product else f"Product #{i.product_id}"
            entry = sales_by_product.setdefault(name, {"qty": 0, "revenue": 0})
            entry["qty"] += i.quantity
            entry["revenue"] += i.quantity * i.unit_price_at_sale
    if sales_by_product:
        item_rows = [["Product", "Quantity", "Revenue"]]
        for name, values in sorted(sales_by_product.items(), key=lambda x: x[1]["qty"], reverse=True):
            item_rows.append([name, str(values["qty"]), format_rwf(values["revenue"])])
        item_table = PDFTable(item_rows, repeatRows=1, colWidths=[105 * mm, 28 * mm, 39 * mm])
        item_table.setStyle(PDFTableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#059669")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F0FDF4")]),
        ]))
        story.append(item_table)
    else:
        story.append(Paragraph("No items sold in this period.", styles["Normal"]))

    story.append(Paragraph("Stock Movements", styles["Section"]))
    if movements:
        movement_rows = [["Date", "Product", "Type", "Change", "Note"]]
        for m in movements:
            product = next((p for p in products if p.id == m.product_id), None)
            movement_rows.append([
                m.created_at.strftime("%d %b %Y %H:%M"),
                product.name if product else f"Product #{m.product_id}",
                m.movement_type,
                f"{m.change_amount:+d}",
                m.note,
            ])
        movement_table = PDFTable(movement_rows, repeatRows=1, colWidths=[34 * mm, 44 * mm, 24 * mm, 18 * mm, 52 * mm])
        movement_table.setStyle(PDFTableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#475569")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 7),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
        ]))
        story.append(movement_table)
    else:
        story.append(Paragraph("No stock movements in this period.", styles["Normal"]))

    story.append(Paragraph("Low Stock Alerts", styles["Section"]))
    if low_stock:
        stock_rows = [["Product", "Category", "Stock", "Threshold"]]
        for p in low_stock:
            stock_rows.append([p.name, p.category, str(p.stock_quantity), str(p.low_stock_threshold)])
        stock_table = PDFTable(stock_rows, repeatRows=1, colWidths=[90 * mm, 40 * mm, 20 * mm, 22 * mm])
        stock_table.setStyle(PDFTableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#B45309")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FFFBEB")]),
        ]))
        story.append(stock_table)
    else:
        story.append(Paragraph("No low-stock products.", styles["Normal"]))

    doc.build(story, onFirstPage=header_footer, onLaterPages=header_footer)
    return buffer.getvalue()

@app.post("/api/reports/email")
def email_report(b: dict, s=Depends(db, scope="function"), u=Depends(admin)):
    # Either RESEND_API_KEY (HTTP, works on Render free tier) or SMTP credentials must be set.
    if not RESEND_API_KEY and (not SMTP_USERNAME or not SMTP_PASSWORD):
        fail("Email is not configured — set RESEND_API_KEY or SMTP_USERNAME/SMTP_PASSWORD", 500)

    period = b.get("period", "daily")
    if period not in ("daily", "weekly", "monthly", "all"):
        fail("Invalid report period")

    recipient_input = (b.get("email") or SMTP_DEFAULT_TO).strip()
    # Support comma-separated recipients (e.g. "a@x.com, b@y.com")
    recipients = [r.strip() for r in recipient_input.split(",") if r.strip()]
    if not recipients:
        fail("A valid recipient email is required")
    invalid = [r for r in recipients if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", r)]
    if invalid:
        fail(f"Invalid email address(es): {', '.join(invalid)}")
    recipient = recipients[0]  # used in return value and plain-text summary

    now = datetime.now()
    def in_period(d):
        if period == "all":
            return True
        if period == "daily":
            return d.date() == now.date()
        if period == "weekly":
            return (now - d).days <= 7
        return d.year == now.year and d.month == now.month

    txns = s.query(Transaction).filter_by(boutique_id=u.boutique_id).order_by(Transaction.id.desc()).all()
    filtered = [t for t in txns if in_period(t.created_at)]
    revenue = sum(t.total_amount for t in filtered)
    all_items = s.query(Item).join(Transaction, Item.transaction_id == Transaction.id).filter(Transaction.boutique_id == u.boutique_id).all()
    filtered_ids = {t.id for t in filtered}
    items_sold = sum(i.quantity for i in all_items if i.transaction_id in filtered_ids)
    movements = s.query(Movement).filter_by(boutique_id=u.boutique_id).order_by(Movement.id.desc()).all()
    filtered_movements = [m for m in movements if in_period(m.created_at)]
    products = s.query(Product).filter_by(boutique_id=u.boutique_id).order_by(Product.name).all()
    low_stock = [p for p in products if p.stock_quantity <= p.low_stock_threshold]

    period_label = {"daily": "Daily", "weekly": "Weekly", "monthly": "Monthly", "all": "General"}[period]
    items_by_txn = {
        t.id: s.query(Item).filter_by(transaction_id=t.id).all()
        for t in filtered
    }
    pdf_bytes = create_report_pdf(
        period_label,
        period,
        u.username,
        filtered,
        items_by_txn,
        filtered_movements,
        products,
        low_stock,
    )
    try:
        if RESEND_API_KEY:
            # Resend HTTPS API — works on Render free tier (port 443, never blocked).
            # Sign up at https://resend.com and add RESEND_API_KEY to Render env vars.
            # The From address must be a domain verified in your Resend account.
            # Until you verify a domain, use the Resend sandbox address:
            #   onboarding@resend.dev  (can only send to your own verified email)
            import base64 as _b64
            import json as _json
            import urllib.error as _uerr
            import urllib.request as _req
            from_addr = SMTP_FROM if SMTP_FROM else "onboarding@resend.dev"
            payload = _json.dumps({
                "from": from_addr,
                "to": recipients,
                "subject": f"{APP_NAME} - {period_label} Activity Report",
                "text": (
                    f"{period_label} report\n\n"
                    f"Transactions: {len(filtered)}\n"
                    f"Items sold: {items_sold}\n"
                    f"Revenue: {format_rwf(revenue)}\n\n"
                    f"Generated by {u.username}."
                ),
                "attachments": [{
                    "filename": f"ubwiza-{period}-report.pdf",
                    "content": _b64.b64encode(pdf_bytes).decode(),
                }],
            }).encode()
            api_req = _req.Request(
                "https://api.resend.com/emails",
                data=payload,
                headers={
                    "Authorization": f"Bearer {RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            try:
                with _req.urlopen(api_req, timeout=30) as resp:
                    result = _json.loads(resp.read())
                    if not result.get("id"):
                        fail("Resend API returned an unexpected response", 502)
            except _uerr.HTTPError as exc:
                body = {}
                try:
                    body = _json.loads(exc.read())
                except Exception:
                    pass
                resend_msg = body.get("message") or body.get("error") or str(exc)
                if exc.code == 403:
                    fail(
                        f"Resend 403 — {resend_msg}. "
                        "Check that your RESEND_API_KEY is correct and that the "
                        "From address is a domain verified in your Resend account "
                        "(or use onboarding@resend.dev for testing).",
                        502,
                    )
                fail(f"Resend API error {exc.code}: {resend_msg}", 502)
        else:
            # SMTP fallback for local development (Render free tier blocks all SMTP ports).
            message = EmailMessage()
            message["Subject"] = f"{APP_NAME} - {period_label} Activity Report"
            message["From"] = SMTP_FROM
            message["To"] = ", ".join(recipients)
            message.set_content(
                f"{period_label} report\n\n"
                f"Transactions: {len(filtered)}\n"
                f"Items sold: {items_sold}\n"
                f"Revenue: {format_rwf(revenue)}\n\n"
                f"Generated by {u.username}."
            )
            message.add_attachment(
                pdf_bytes,
                maintype="application",
                subtype="pdf",
                filename=f"ubwiza-{period}-report.pdf",
            )
            if SMTP_PORT == 465:
                with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=SMTP_TIMEOUT) as smtp:
                    smtp.login(SMTP_USERNAME, SMTP_PASSWORD)
                    smtp.send_message(message)
            else:
                with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=SMTP_TIMEOUT) as smtp:
                    smtp.ehlo()
                    if SMTP_USE_TLS:
                        smtp.starttls()
                    smtp.login(SMTP_USERNAME, SMTP_PASSWORD)
                    smtp.send_message(message)
    except HTTPException:
        raise
    except Exception as e:
        fail(f"Could not send report: {str(e)}", 502)

    return {"recipient": ", ".join(recipients), "sent": True}
