import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');
const invoicePdfPath = path.join(rootDir, 'invoice-demo.pdf');
const orderJsonPath = path.join(rootDir, 'order.json');

async function startTestServer(t) {
  const db = openDatabase({ dbPath: ':memory:', orderJsonPath });
  const server = createApp({
    db,
    publicDir,
    invoicePdfPath,
    orderJsonPath,
    logger: { error() {} },
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  const body = await response.json();
  return { response, body };
}

async function setScenario(baseUrl, scenario) {
  return getJson(`${baseUrl}/api/orders/853933/demo-scenario`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scenario }),
  });
}

test('default order matches the training data', async (t) => {
  const baseUrl = await startTestServer(t);
  const { response, body: order } = await getJson(`${baseUrl}/api/orders/853933`);

  assert.equal(response.status, 200);
  assert.equal(order.number, '853933');
  assert.equal(order.processingStatus, 'matching');
  assert.equal(order.paymentStatus, 'unpaid');
  assert.equal(order.totalKopecks, 13178600);
  assert.equal(order.totalCount, 10);
  assert.equal(order.matchedCount, 9);
  assert.equal(order.pendingCount, 1);
  assert.equal(order.totalIsFinal, false);
  assert.equal(order.invoice.available, true);
  assert.equal(order.invoice.number, 'DEMO-853933');
  assert.equal(order.payer.name, 'ООО Учебный покупатель');
  assert.equal(order.items.length, 10);

  const pending = order.items.find((item) => item.position === 10);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.clientName, 'Тройник DN160/110 45°');
  assert.equal(pending.quantity, 4);
  assert.equal(pending.unitPriceKopecks, null);
  assert.equal(pending.lineTotalKopecks, null);
  assert.equal(pending.supplierName, null);
  assert.equal(pending.shippingEta, null);

  const matchedSum = order.items
    .filter((item) => item.status === 'matched')
    .reduce((sum, item) => sum + item.lineTotalKopecks, 0);
  assert.equal(matchedSum, 13178600);

  for (const item of order.items.filter((entry) => entry.status === 'matched')) {
    assert.equal(item.lineTotalKopecks, item.quantity * item.unitPriceKopecks);
  }
});

test('invoice is downloadable as a PDF attachment', async (t) => {
  const baseUrl = await startTestServer(t);
  const response = await fetch(`${baseUrl}/api/orders/853933/invoice`);

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^application\/pdf/);
  assert.match(
    response.headers.get('content-disposition'),
    /^attachment; filename="invoice-DEMO-853933\.pdf"$/,
  );
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(bytes.length > 10_000);
});

test('demo scenarios change the order coherently and persist', async (t) => {
  const baseUrl = await startTestServer(t);

  const offer = await setScenario(baseUrl, 'offer_ready');
  assert.equal(offer.response.status, 200);
  assert.equal(offer.body.processingStatus, 'offer_ready');
  assert.equal(offer.body.paymentStatus, 'unpaid');
  assert.equal(offer.body.matchedCount, 10);
  assert.equal(offer.body.pendingCount, 0);
  assert.equal(offer.body.totalIsFinal, true);
  assert.equal(offer.body.totalKopecks, 13878600);
  const demoItem = offer.body.items.find((item) => item.position === 10);
  assert.equal(demoItem.status, 'matched');
  assert.equal(demoItem.isDemoOffer, true);
  assert.equal(demoItem.lineTotalKopecks, demoItem.quantity * demoItem.unitPriceKopecks);

  const persisted = await getJson(`${baseUrl}/api/orders/853933`);
  assert.equal(persisted.body.scenario, 'offer_ready');
  assert.equal(persisted.body.totalKopecks, 13878600);

  const received = await setScenario(baseUrl, 'received');
  assert.equal(received.response.status, 200);
  assert.equal(received.body.processingStatus, 'received');
  assert.equal(received.body.paymentStatus, 'not_issued');
  assert.equal(received.body.matchedCount, 0);
  assert.equal(received.body.totalKopecks, 0);
  assert.equal(received.body.invoice.available, false);
  assert.equal(received.body.items.every((item) => item.status === 'pending'), true);

  const invoiceUnavailable = await fetch(`${baseUrl}/api/orders/853933/invoice`);
  assert.equal(invoiceUnavailable.status, 409);

  const fulfilled = await setScenario(baseUrl, 'fulfillment');
  assert.equal(fulfilled.body.processingStatus, 'fulfillment');
  assert.equal(fulfilled.body.paymentStatus, 'paid');

  const completed = await setScenario(baseUrl, 'completed');
  assert.equal(completed.body.processingStatus, 'completed');
  assert.equal(completed.body.paymentStatus, 'paid');

  const matching = await setScenario(baseUrl, 'matching');
  assert.equal(matching.response.status, 200);
  assert.equal(matching.body.processingStatus, 'matching');
  assert.equal(matching.body.paymentStatus, 'unpaid');
  assert.equal(matching.body.matchedCount, 9);
  assert.equal(matching.body.pendingCount, 1);
  assert.equal(matching.body.totalKopecks, 13178600);
  const pending = matching.body.items.find((item) => item.position === 10);
  assert.equal(pending.status, 'pending');
  assert.equal(pending.unitPriceKopecks, null);
  assert.equal(pending.lineTotalKopecks, null);
  assert.equal(pending.isDemoOffer, false);
});

test('validation errors and static frontend responses', async (t) => {
  const baseUrl = await startTestServer(t);

  const badScenario = await setScenario(baseUrl, 'something-else');
  assert.equal(badScenario.response.status, 400);

  const missingOrder = await getJson(`${baseUrl}/api/orders/000000`);
  assert.equal(missingOrder.response.status, 404);

  const scenarios = await getJson(`${baseUrl}/api/scenarios`);
  assert.equal(scenarios.response.status, 200);
  assert.deepEqual(
    scenarios.body.scenarios.map((scenario) => scenario.key),
    ['received', 'matching', 'offer_ready', 'fulfillment', 'completed'],
  );

  const index = await fetch(`${baseUrl}/`);
  assert.equal(index.status, 200);
  assert.match(index.headers.get('content-type'), /^text\/html/);
  const html = await index.text();
  assert.match(html, /Кабинет покупателя/);

  const orderPage = await fetch(`${baseUrl}/order/853933`);
  assert.equal(orderPage.status, 200);

  const traversal = await fetch(`${baseUrl}/..%2f..%2forder.json`);
  assert.equal(traversal.status, 404);

  const health = await getJson(`${baseUrl}/api/health`);
  assert.deepEqual(health.body, { status: 'ok' });
});
