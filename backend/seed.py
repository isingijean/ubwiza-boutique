"""Create all tables, seed default categories/accounts, and (for an empty
shop) insert demo products. Safe to run repeatedly."""
from app import *

Base.metadata.create_all(engine)
seed_defaults()
with Session.begin() as s:
    if s.query(Product).count():
        raise SystemExit("Already seeded")
    a = s.query(User).filter_by(role="admin").first()
    for n, sku, c, size, col, cost, price, q in [("Silk Floral Midi Dress","DRS-001","Dresses","M","Rose Pink",28000,48000,7),
        ("Strappy Block Heels","SHO-001","Shoes","38","Black",22000,38000,2), ("Leather Tote","BAG-001","Handbags","One Size","Tan",30000,52000,5),
        ("Gold Hoop Earrings","ACC-001","Accessories","One Size","Gold",4000,9000,15), ("Linen Blouse","TOP-001","Tops","L","White",9000,18000,0),
        ("High Waist Trousers","TRS-001","Trousers","32","Navy",14000,26000,8)]:
        create(s, a, dict(name=n, sku=sku, category=c, size=size, color=col, costPrice=cost, sellingPrice=price), q, "Seed stock")
print("Seed complete")
