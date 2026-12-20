import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './src/app.js';
import { openDatabase } from './src/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';
const dbPath = process.env.DB_PATH ?? path.join(__dirname, 'data', 'cabinet.sqlite');
const publicDir = path.join(__dirname, 'public');
const invoicePdfPath = process.env.INVOICE_PDF_PATH ?? path.join(__dirname, 'invoice-demo.pdf');
const orderJsonPath = process.env.ORDER_JSON_PATH ?? path.join(__dirname, 'order.json');

const db = openDatabase({ dbPath, orderJsonPath });
const server = createApp({
  db,
  publicDir,
  invoicePdfPath,
  orderJsonPath,
});

server.listen(port, host, () => {
  console.log(`Cabinet prototype is running at http://localhost:${port}`);
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors on shutdown
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
