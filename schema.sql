CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  item_title TEXT NOT NULL,
  price_czk INTEGER NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'new'
);
