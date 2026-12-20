import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dbPath = process.env.DB_PATH ?? path.join(rootDir, 'data', 'cabinet.sqlite');
const orderJsonPath = process.env.ORDER_JSON_PATH ?? path.join(rootDir, 'order.json');

for (const suffix of ['', '-shm', '-wal']) {
  const file = `${dbPath}${suffix}`;
  if (fs.existsSync(file)) fs.rmSync(file);
}

const db = openDatabase({ dbPath, orderJsonPath });
const order = db.prepare('SELECT number, processing_status, payment_status FROM orders LIMIT 1').get();
db.close();
console.log(`Database reset and seeded at ${dbPath}`);
if (order) {
  console.log(`Order ${order.number}: ${order.processing_status} / ${order.payment_status}`);
}
