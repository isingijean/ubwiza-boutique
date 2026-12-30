-- Multi-tenant schema: every data table is scoped to a boutique.
-- Run apply_schema.py to create/migrate; this file documents the full structure.

CREATE TABLE boutiques (
	id INTEGER NOT NULL AUTO_INCREMENT,
	name VARCHAR(120),
	slug VARCHAR(60),
	owner_email VARCHAR(120),
	active BOOL,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (slug)
);

CREATE TABLE superadmins (
	id INTEGER NOT NULL AUTO_INCREMENT,
	username VARCHAR(50),
	password_hash VARCHAR(200),
	active BOOL,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (username)
);

CREATE TABLE roles (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	name VARCHAR(20),
	PRIMARY KEY (id),
	UNIQUE (boutique_id, name),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id)
);

CREATE TABLE users (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	username VARCHAR(50),
	password_hash VARCHAR(200),
	role_id INTEGER,
	role VARCHAR(10),
	active BOOL,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (boutique_id, username),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id),
	FOREIGN KEY(role_id) REFERENCES roles (id)
);

CREATE TABLE categories (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	name VARCHAR(40),
	PRIMARY KEY (id),
	UNIQUE (boutique_id, name),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id)
);

CREATE TABLE products (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	name VARCHAR(150),
	sku VARCHAR(60),
	category VARCHAR(40),
	size VARCHAR(30),
	color VARCHAR(40),
	cost_price INTEGER NOT NULL,
	selling_price INTEGER NOT NULL,
	stock_quantity INTEGER NOT NULL,
	low_stock_threshold INTEGER NOT NULL,
	image_url MEDIUMTEXT,
	days_since_last_sale INTEGER NOT NULL,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (boutique_id, sku),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id)
);

CREATE TABLE customer_requests (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	name VARCHAR(150),
	category VARCHAR(40),
	variant VARCHAR(80),
	note VARCHAR(255),
	request_count INTEGER NOT NULL,
	image_url MEDIUMTEXT,
	sent_to_market BOOL,
	created_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id)
);

CREATE TABLE market_list (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	product_id INTEGER,
	name VARCHAR(150),
	category VARCHAR(40),
	size VARCHAR(30),
	color VARCHAR(40),
	is_new_item BOOL,
	planned_qty INTEGER NOT NULL,
	planned_cost INTEGER NOT NULL,
	actual_qty INTEGER NOT NULL,
	unit_cost INTEGER NOT NULL,
	selling_price INTEGER NOT NULL,
	image_url MEDIUMTEXT,
	status VARCHAR(12),
	note VARCHAR(255),
	approved_at DATETIME,
	created_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id),
	FOREIGN KEY(product_id) REFERENCES products (id)
);

CREATE TABLE transactions (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	receipt_code VARCHAR(30),
	subtotal INTEGER NOT NULL,
	discount INTEGER NOT NULL,
	total_amount INTEGER NOT NULL,
	payment_method VARCHAR(30),
	user_id INTEGER,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (receipt_code),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE transaction_items (
	id INTEGER NOT NULL AUTO_INCREMENT,
	transaction_id INTEGER NOT NULL,
	product_id INTEGER NOT NULL,
	quantity INTEGER NOT NULL,
	original_price INTEGER NOT NULL,
	unit_price_at_sale INTEGER NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(transaction_id) REFERENCES transactions (id),
	FOREIGN KEY(product_id) REFERENCES products (id)
);

CREATE TABLE stock_movements (
	id INTEGER NOT NULL AUTO_INCREMENT,
	boutique_id INTEGER NOT NULL,
	product_id INTEGER NOT NULL,
	change_amount INTEGER NOT NULL,
	movement_type ENUM('NEW','RESTOCK','SALE','RETURN','DAMAGE'),
	note VARCHAR(255),
	user_id INTEGER,
	created_at DATETIME,
	PRIMARY KEY (id),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id),
	FOREIGN KEY(product_id) REFERENCES products (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE processed_sync_keys (
	id INTEGER NOT NULL AUTO_INCREMENT,
	idempotency_key VARCHAR(64),
	action_type VARCHAR(30),
	boutique_id INTEGER,
	user_id INTEGER,
	created_at DATETIME,
	PRIMARY KEY (id),
	UNIQUE (idempotency_key),
	FOREIGN KEY(boutique_id) REFERENCES boutiques (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);
