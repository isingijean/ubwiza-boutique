from datetime import datetime
from ssl import CERT_NONE, create_default_context
from sqlalchemy import *
from sqlalchemy.orm import declarative_base, sessionmaker
from sqlalchemy.dialects.mysql import MEDIUMTEXT
from config import DATABASE_URL, DB_SSL

_connect_args = {}
if DB_SSL:
    context = create_default_context()
    context.check_hostname = False
    context.verify_mode = CERT_NONE
    _connect_args["ssl"] = context
engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=_connect_args)
Session = sessionmaker(engine)
Base = declarative_base()
Img = Text().with_variant(MEDIUMTEXT(), "mysql")
S = lambda n=150, **k: Column(String(n), default="", **k)
I = lambda d=0: Column(Integer, default=d, nullable=False)
PK = lambda: Column(Integer, primary_key=True)
At = lambda: Column(DateTime, default=datetime.now)
FK = lambda t, null=False: Column(ForeignKey(t + ".id"), nullable=null)

# ---------------------------------------------------------------------------
# Boutique — the top-level tenant.  Every other table is scoped to one.
# ---------------------------------------------------------------------------
class Boutique(Base):
    __tablename__ = "boutiques"
    id = PK()
    name = S(120)                   # display name, e.g. "Amahoro Fashion"
    slug = S(60, unique=True)       # url-safe handle, e.g. "amahoro-fashion"
    owner_email = S(120)
    active = Column(Boolean, default=True)
    created_at = At()

# ---------------------------------------------------------------------------
# Roles — defined per boutique so each tenant can see its own role list.
# Default roles are "admin" and "manager"; more can be added per boutique.
# ---------------------------------------------------------------------------
class Role(Base):
    __tablename__ = "roles"
    id = PK()
    boutique_id = FK("boutiques")
    name = S(20)                    # e.g. "admin", "manager", "cashier"
    __table_args__ = (UniqueConstraint("boutique_id", "name", name="uq_role_boutique_name"),)

# ---------------------------------------------------------------------------
# SuperAdmin — platform-level account not scoped to any boutique.
# Can list all boutiques and register new ones without needing the secret.
# ---------------------------------------------------------------------------
class SuperAdmin(Base):
    __tablename__ = "superadmins"
    id = PK()
    username = S(50, unique=True)
    password_hash = S(200)
    active = Column(Boolean, default=True)
    created_at = At()

# ---------------------------------------------------------------------------
# Users — scoped to a boutique; role stored as FK to roles table
# ---------------------------------------------------------------------------
class User(Base):
    __tablename__ = "users"
    id = PK()
    boutique_id = FK("boutiques")
    username = S(50)
    password_hash = S(200)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=True)
    # role VARCHAR kept for backward-compat read; always kept in sync with role_id
    role = S(10)
    active = Column(Boolean, default=True)
    created_at = At()
    __table_args__ = (UniqueConstraint("boutique_id", "username", name="uq_user_boutique_username"),)

class Product(Base):
    __tablename__ = "products"
    id = PK()
    boutique_id = FK("boutiques")
    name = S(); sku = S(60); category = S(40); size = S(30); color = S(40)
    cost_price = I(); selling_price = I(); stock_quantity = I()
    low_stock_threshold = I(2); image_url = Column(Img)
    days_since_last_sale = I(); created_at = At()
    __table_args__ = (UniqueConstraint("boutique_id", "sku", name="uq_product_boutique_sku"),)

class Transaction(Base):
    __tablename__ = "transactions"
    id = PK()
    boutique_id = FK("boutiques")
    receipt_code = S(30, unique=True); subtotal = I(); discount = I()
    total_amount = I(); payment_method = S(30); user_id = FK("users", True); created_at = At()

class Item(Base):
    __tablename__ = "transaction_items"
    id = PK(); transaction_id = FK("transactions"); product_id = FK("products")
    quantity = I(); original_price = I(); unit_price_at_sale = I()

class Movement(Base):
    __tablename__ = "stock_movements"
    id = PK()
    boutique_id = FK("boutiques")
    product_id = FK("products"); change_amount = I()
    movement_type = Column(Enum("NEW", "RESTOCK", "SALE", "RETURN", "DAMAGE"))
    note = S(255); user_id = FK("users", True); created_at = At()

class Request(Base):
    __tablename__ = "customer_requests"
    id = PK()
    boutique_id = FK("boutiques")
    name = S(); category = S(40); variant = S(80); note = S(255)
    request_count = I(1); image_url = Column(Img)
    sent_to_market = Column(Boolean, default=False); created_at = At()

class Market(Base):
    __tablename__ = "market_list"
    id = PK()
    boutique_id = FK("boutiques")
    product_id = FK("products", True); name = S(); category = S(40); size = S(30); color = S(40)
    is_new_item = Column(Boolean, default=False); planned_qty = I(1); planned_cost = I()
    actual_qty = I(1); unit_cost = I(); selling_price = I(); image_url = Column(Img)
    status = S(12); note = S(255); approved_at = Column(DateTime); created_at = At()

class Category(Base):
    __tablename__ = "categories"
    id = PK()
    boutique_id = FK("boutiques")
    name = S(40)
    __table_args__ = (UniqueConstraint("boutique_id", "name", name="uq_category_boutique_name"),)

class SyncKey(Base):
    __tablename__ = "processed_sync_keys"
    id = PK(); idempotency_key = S(64, unique=True); action_type = S(30)
    boutique_id = FK("boutiques", True); user_id = FK("users", True); created_at = At()

DEFAULT_CATEGORIES = ["Dresses", "Shoes", "Handbags", "Accessories", "Tops", "Trousers"]
