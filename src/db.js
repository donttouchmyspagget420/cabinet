import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const SCHEMA_PATH = path.join(ROOT_DIR, 'schema.sql');

export const DEFAULT_ORDER_JSON = path.join(ROOT_DIR, 'order.json');

export const SCENARIOS = {
  received: {
    label: 'Заявка получена',
    hint: 'Все позиции ожидают подбора, счёт ещё не выставлен.',
    processingStatus: 'received',
    paymentStatus: 'not_issued',
    itemsMode: 'pending',
  },
  matching: {
    label: 'Идёт подбор товаров (9 из 10)',
    hint: 'Исходные данные заявки: 9 позиций подобраны, 1 ожидает подбора.',
    processingStatus: 'matching',
    paymentStatus: 'unpaid',
    itemsMode: 'original',
  },
  offer_ready: {
    label: 'Предложение готово (все 10 позиций)',
    hint: 'Демо-сценарий: 10-я позиция подобрана по условной демо-цене, итог окончательный.',
    processingStatus: 'offer_ready',
    paymentStatus: 'unpaid',
    itemsMode: 'demo_all',
  },
  fulfillment: {
    label: 'Оплачено, сборка и отгрузка',
    hint: 'Демо-сценарий: счёт оплачен, заказ готовится к отгрузке.',
    processingStatus: 'fulfillment',
    paymentStatus: 'paid',
    itemsMode: 'demo_all',
  },
  completed: {
    label: 'Заявка выполнена',
    hint: 'Демо-сценарий: все позиции отгружены, заявка закрыта.',
    processingStatus: 'completed',
    paymentStatus: 'paid',
    itemsMode: 'demo_all',
  },
};

export class OrderNotFoundError extends Error {
  constructor(number) {
    super(`Order ${number} not found`);
    this.name = 'OrderNotFoundError';
    this.statusCode = 404;
  }
}

export class UnknownScenarioError extends Error {
  constructor(scenario) {
    super(`Unknown scenario: ${scenario}`);
    this.name = 'UnknownScenarioError';
    this.statusCode = 400;
  }
}

export function loadOrderJson(orderJsonPath = DEFAULT_ORDER_JSON) {
  const raw = fs.readFileSync(orderJsonPath, 'utf8');
  const order = JSON.parse(raw);
  if (!order || !order.number || !Array.isArray(order.items)) {
    throw new Error(`Invalid order JSON: ${orderJsonPath}`);
  }
  return order;
}

function itemFromJson(item) {
  const matched = item.status === 'matched';
  if (matched) {
    const expected = item.quantity * item.unitPriceKopecks;
    if (!Number.isInteger(item.unitPriceKopecks) || expected !== item.lineTotalKopecks) {
      throw new Error(`Line total mismatch for position ${item.id}`);
    }
  }
  return {
    position: item.id,
    clientName: item.clientName,
    supplierName: matched ? item.supplierName : null,
    supplierSku: matched ? item.supplierSku : null,
    quantity: item.quantity,
    unit: item.unit,
    unitPriceKopecks: matched ? item.unitPriceKopecks : null,
    lineTotalKopecks: matched ? item.lineTotalKopecks : null,
    shippingEta: matched ? item.shippingEta : null,
    status: matched ? 'matched' : 'pending',
    isDemoOffer: 0,
  };
}

function pendingItemFromJson(item) {
  return { ...itemFromJson(item), ...stripOffer() };
}

function stripOffer() {
  return {
    supplierName: null,
    supplierSku: null,
    unitPriceKopecks: null,
    lineTotalKopecks: null,
    shippingEta: null,
    status: 'pending',
    isDemoOffer: 0,
  };
}

/**
 * Demo-only offer for position 10 so the "offer ready" scenario can be shown.
 * It is explicitly flagged with isDemoOffer and never used in the default state.
 */
function applyDemoOffer(items) {
  const positionTen = items.find((item) => item.position === 10);
  if (!positionTen) return items;
  return items.map((item) => {
    if (item.position !== 10) return item;
    return {
      ...item,
      supplierName: 'Тройник ПВХ для наружной канализации DN160/110, 45°',
      supplierSku: 'DEMO-010',
      unitPriceKopecks: 175000,
      lineTotalKopecks: 700000,
      shippingEta: '2-3 рабочих дня после оплаты',
      status: 'matched',
      isDemoOffer: 1,
    };
  });
}

function buildItems(seedOrder, itemsMode) {
  const base = seedOrder.items.map(itemFromJson);
  if (itemsMode === 'original') return base;
  if (itemsMode === 'pending') {
    return seedOrder.items.map(pendingItemFromJson);
  }
  if (itemsMode === 'demo_all') return applyDemoOffer(base);
  throw new Error(`Unknown items mode: ${itemsMode}`);
}

function buildEvents(scenario) {
  const events = [
    {
      kind: 'processing',
      status: 'received',
      title: 'Заявка получена',
      details: 'Заявка зарегистрирована в кабинете покупателя.',
    },
  ];

  if (scenario === 'received') return events;

  events.push({
    kind: 'processing',
    status: 'matching',
    title: 'Начат подбор товаров',
    details: 'Менеджер проверяет позиции заявки и подбирает аналоги у поставщиков.',
  });

  if (scenario === 'matching') {
    events.push({
      kind: 'system',
      status: null,
      title: 'Подобрано 9 из 10 позиций',
      details: 'По подобранным позициям зафиксированы цены и сроки отгрузки. Одна позиция ожидает подбора.',
    });
    events.push({
      kind: 'payment',
      status: 'unpaid',
      title: 'Счёт сформирован на подобранные позиции',
      details: 'Счёт №DEMO-853933 доступен для скачивания. Сумма предварительная: одна позиция ещё подбирается.',
    });
    return events;
  }

  events.push({
    kind: 'system',
    status: null,
    title: 'Все 10 позиций подобраны',
    details: 'Для 10-й позиции в демо-сценарии показана условная демо-цена.',
  });
  events.push({
    kind: 'payment',
    status: 'unpaid',
    title: 'Счёт сформирован',
    details: 'Счёт №DEMO-853933 доступен для скачивания и ожидает оплаты.',
  });

  if (scenario === 'offer_ready') {
    events.push({
      kind: 'processing',
      status: 'offer_ready',
      title: 'Предложение готово',
      details: 'Все позиции оценены, итог окончательный. Проверьте состав предложения и оплатите счёт.',
    });
    return events;
  }

  events.push({
    kind: 'payment',
    status: 'paid',
    title: 'Оплата получена',
    details: 'Оплата по счёту №DEMO-853933 подтверждена.',
  });
  events.push({
    kind: 'processing',
    status: 'fulfillment',
    title: 'Заказ передан на сборку и отгрузку',
    details: 'Сроки отгрузки по каждой позиции указаны в составе заявки.',
  });

  if (scenario === 'fulfillment') return events;

  events.push({
    kind: 'processing',
    status: 'completed',
    title: 'Заявка выполнена',
    details: 'Все позиции отгружены, заявка закрыта.',
  });
  return events;
}

function insertEvents(db, orderId, scenario) {
  const definitions = buildEvents(scenario);
  const stepMs = 42 * 60 * 1000;
  const latestAt = Date.now() - 5 * 60 * 1000;
  const insert = db.prepare(
    `INSERT INTO order_events (order_id, kind, status, title, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  definitions.forEach((event, index) => {
    const minutesBack = (definitions.length - 1 - index) * stepMs;
    insert.run(
      orderId,
      event.kind,
      event.status,
      event.title,
      event.details,
      new Date(latestAt - minutesBack).toISOString(),
    );
  });
}

function insertItems(db, orderId, items) {
  const insert = db.prepare(
    `INSERT INTO items (
       order_id, position, client_name, supplier_name, supplier_sku,
       quantity, unit, unit_price_kopecks, line_total_kopecks,
       shipping_eta, status, is_demo_offer
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const item of items) {
    insert.run(
      orderId,
      item.position,
      item.clientName,
      item.supplierName,
      item.supplierSku,
      item.quantity,
      item.unit,
      item.unitPriceKopecks,
      item.lineTotalKopecks,
      item.shippingEta,
      item.status,
      item.isDemoOffer ?? 0,
    );
  }
}

function insertSeedOrder(db, seedOrder) {
  const now = new Date().toISOString();
  const invoice = seedOrder.invoice ?? {};
  const payer = seedOrder.payer ?? {};
  const result = db
    .prepare(
      `INSERT INTO orders (
         number, processing_status, payment_status, currency,
         invoice_number, invoice_filename, invoice_is_training, invoice_note,
         processing_note, payer_name, payer_inn, payer_kpp, payer_address,
         payer_email, payer_is_fictional, payer_note, demo_scenario,
         created_at, updated_at
       ) VALUES (?, 'matching', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'matching', ?, ?)`,
    )
    .run(
      String(seedOrder.number),
      seedOrder.paymentStatus === 'paid' ? 'paid' : 'unpaid',
      seedOrder.currency ?? 'RUB',
      invoice.number ?? null,
      invoice.filename ?? null,
      invoice.isTraining === false ? 0 : 1,
      invoice.note ?? null,
      seedOrder.processingNote ?? null,
      payer.name ?? '',
      payer.inn ?? '',
      payer.kpp ?? '',
      payer.address ?? '',
      payer.email ?? '',
      payer.isFictional === false ? 0 : 1,
      payer.note ?? null,
      now,
      now,
    );
  return Number(result.lastInsertRowid);
}

export function seedIfEmpty(db, orderJsonPath = DEFAULT_ORDER_JSON) {
  const row = db.prepare('SELECT COUNT(*) AS count FROM orders').get();
  if (row.count > 0) return false;

  const seedOrder = loadOrderJson(orderJsonPath);
  const scenario = SCENARIOS.matching;
  const items = buildItems(seedOrder, scenario.itemsMode);

  db.exec('BEGIN');
  try {
    const orderId = insertSeedOrder(db, seedOrder);
    insertItems(db, orderId, items);
    insertEvents(db, orderId, 'matching');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return true;
}

export function openDatabase({ dbPath, orderJsonPath = DEFAULT_ORDER_JSON, seed = true } = {}) {
  if (
    !dbPath ||
    dbPath === ':memory:' ||
    dbPath.startsWith('file:')
  ) {
    // DatabaseSync accepts :memory: and file: URIs.
  } else {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:' && !dbPath.startsWith('file:')) {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(fs.readFileSync(SCHEMA_PATH, 'utf8'));
  if (seed) seedIfEmpty(db, orderJsonPath);
  return db;
}

function mapItem(row) {
  return {
    id: row.position,
    position: row.position,
    clientName: row.client_name,
    supplierName: row.supplier_name,
    supplierSku: row.supplier_sku,
    quantity: row.quantity,
    unit: row.unit,
    unitPriceKopecks: row.unit_price_kopecks,
    lineTotalKopecks: row.line_total_kopecks,
    shippingEta: row.shipping_eta,
    status: row.status,
    isDemoOffer: Boolean(row.is_demo_offer),
  };
}

function mapEvent(row) {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    title: row.title,
    details: row.details,
    createdAt: row.created_at,
  };
}

export function getOrderRow(db, number) {
  const row = db.prepare('SELECT * FROM orders WHERE number = ?').get(String(number));
  if (!row) throw new OrderNotFoundError(number);
  return row;
}

export function getOrderDto(db, number) {
  const row = getOrderRow(db, number);
  const itemRows = db
    .prepare('SELECT * FROM items WHERE order_id = ? ORDER BY position ASC')
    .all(row.id);
  const eventRows = db
    .prepare('SELECT * FROM order_events WHERE order_id = ? ORDER BY created_at DESC, id DESC')
    .all(row.id);

  const items = itemRows.map(mapItem);
  const matchedItems = items.filter((item) => item.status === 'matched');
  const pendingItems = items.filter((item) => item.status === 'pending');
  const totalKopecks = matchedItems.reduce((sum, item) => sum + item.lineTotalKopecks, 0);
  const totalCount = items.length;
  const matchedCount = matchedItems.length;
  const allMatched = pendingItems.length === 0 && totalCount > 0;
  const totalIsFinal =
    allMatched && ['offer_ready', 'fulfillment', 'completed'].includes(row.processing_status);
  const invoiceAvailable = matchedCount > 0 && row.processing_status !== 'received';

  return {
    number: row.number,
    processingStatus: row.processing_status,
    paymentStatus: row.payment_status,
    currency: row.currency,
    totalKopecks,
    totalCount,
    matchedCount,
    pendingCount: pendingItems.length,
    allMatched,
    totalIsFinal,
    processingNote: row.processing_note,
    scenario: row.demo_scenario,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    payer: {
      name: row.payer_name,
      inn: row.payer_inn,
      kpp: row.payer_kpp,
      address: row.payer_address,
      email: row.payer_email,
      isFictional: Boolean(row.payer_is_fictional),
      note: row.payer_note,
    },
    invoice: {
      number: row.invoice_number,
      filename: row.invoice_filename,
      isTraining: Boolean(row.invoice_is_training),
      note: row.invoice_note,
      available: invoiceAvailable,
      downloadUrl: `/api/orders/${encodeURIComponent(row.number)}/invoice`,
    },
    items,
    events: eventRows.map(mapEvent),
  };
}

export function applyScenario(db, number, scenarioKey, orderJsonPath = DEFAULT_ORDER_JSON) {
  const scenario = SCENARIOS[scenarioKey];
  if (!scenario) throw new UnknownScenarioError(scenarioKey);

  const order = getOrderRow(db, number);
  const seedOrder = loadOrderJson(orderJsonPath);
  const items = buildItems(seedOrder, scenario.itemsMode);
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM items WHERE order_id = ?').run(order.id);
    db.prepare('DELETE FROM order_events WHERE order_id = ?').run(order.id);
    insertItems(db, order.id, items);
    db.prepare(
      `UPDATE orders
       SET processing_status = ?, payment_status = ?, demo_scenario = ?, updated_at = ?
       WHERE id = ?`,
    ).run(scenario.processingStatus, scenario.paymentStatus, scenarioKey, now, order.id);
    insertEvents(db, order.id, scenarioKey);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return getOrderDto(db, number);
}
