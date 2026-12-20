CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  processing_status TEXT NOT NULL CHECK (processing_status IN ('received', 'matching', 'offer_ready', 'fulfillment', 'completed')),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('not_issued', 'unpaid', 'paid')),
  currency TEXT NOT NULL DEFAULT 'RUB',
  invoice_number TEXT,
  invoice_filename TEXT,
  invoice_is_training INTEGER NOT NULL DEFAULT 1,
  invoice_note TEXT,
  processing_note TEXT,
  payer_name TEXT NOT NULL,
  payer_inn TEXT NOT NULL,
  payer_kpp TEXT NOT NULL,
  payer_address TEXT NOT NULL,
  payer_email TEXT NOT NULL,
  payer_is_fictional INTEGER NOT NULL DEFAULT 1,
  payer_note TEXT,
  demo_scenario TEXT NOT NULL DEFAULT 'matching',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  client_name TEXT NOT NULL,
  supplier_name TEXT,
  supplier_sku TEXT,
  quantity INTEGER NOT NULL,
  unit TEXT NOT NULL,
  unit_price_kopecks INTEGER,
  line_total_kopecks INTEGER,
  shipping_eta TEXT,
  status TEXT NOT NULL CHECK (status IN ('matched', 'pending')),
  is_demo_offer INTEGER NOT NULL DEFAULT 0,
  UNIQUE (order_id, position),
  CHECK (
    (status = 'pending' AND supplier_name IS NULL AND unit_price_kopecks IS NULL AND line_total_kopecks IS NULL)
    OR
    (status = 'matched' AND supplier_name IS NOT NULL AND unit_price_kopecks IS NOT NULL AND line_total_kopecks IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('processing', 'payment', 'system')),
  status TEXT,
  title TEXT NOT NULL,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_items_order_id ON items(order_id);
CREATE INDEX IF NOT EXISTS idx_events_order_id ON order_events(order_id);
