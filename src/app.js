import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import {
  SCENARIOS,
  OrderNotFoundError,
  UnknownScenarioError,
  applyScenario,
  getOrderDto,
  getOrderRow,
} from './db.js';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

const MAX_BODY_BYTES = 64 * 1024;

function sendJson(res, statusCode, payload, method = 'GET') {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(method === 'HEAD' ? undefined : body);
}

function sendText(res, statusCode, text, method = 'GET') {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(method === 'HEAD' ? undefined : text);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendFile(res, filePath, method, extraHeaders = {}) {
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
  } catch {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  if (method === 'HEAD') {
    res.end();
  } else {
    fs.createReadStream(filePath).pipe(res);
  }
  return true;
}

function safePublicFile(publicDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(publicDir, relative);
  const root = path.resolve(publicDir);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

export function createApp({ db, publicDir, invoicePdfPath, orderJsonPath, logger = console }) {
  const resolvedPublicDir = path.resolve(publicDir);
  const indexHtmlPath = path.join(resolvedPublicDir, 'index.html');

  return createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      sendText(res, 400, 'Bad request', method);
      return;
    }
    const pathname = url.pathname;

    try {
      if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
        sendJson(res, 200, { status: 'ok' }, method);
        return;
      }

      if (pathname === '/api/scenarios' && (method === 'GET' || method === 'HEAD')) {
        const scenarios = Object.entries(SCENARIOS).map(([key, value]) => ({
          key,
          label: value.label,
          hint: value.hint,
        }));
        sendJson(res, 200, { scenarios }, method);
        return;
      }

      const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
      if (orderMatch && (method === 'GET' || method === 'HEAD')) {
        const dto = getOrderDto(db, decodeURIComponent(orderMatch[1]));
        sendJson(res, 200, dto, method);
        return;
      }

      const scenarioMatch = pathname.match(/^\/api\/orders\/([^/]+)\/demo-scenario$/);
      if (scenarioMatch && method === 'POST') {
        const number = decodeURIComponent(scenarioMatch[1]);
        const body = await readJsonBody(req);
        const dto = applyScenario(db, number, body?.scenario, orderJsonPath);
        sendJson(res, 200, dto, method);
        return;
      }

      const invoiceMatch = pathname.match(/^\/api\/orders\/([^/]+)\/invoice$/);
      if (invoiceMatch && (method === 'GET' || method === 'HEAD')) {
        const number = decodeURIComponent(invoiceMatch[1]);
        getOrderRow(db, number); // 404 if the order does not exist
        const dto = getOrderDto(db, number);
        if (!dto.invoice.available) {
          sendJson(res, 409, { error: 'Invoice is not available yet' }, method);
          return;
        }
        if (!fs.existsSync(invoicePdfPath)) {
          sendJson(res, 404, { error: 'Invoice PDF file is missing' }, method);
          return;
        }
        const downloadName = `invoice-${String(dto.invoice.number ?? number).replace(/[^A-Za-z0-9._-]/g, '_')}.pdf`;
        const sent = sendFile(res, invoicePdfPath, method, {
          'Content-Disposition': `attachment; filename="${downloadName}"`,
          'Cache-Control': 'no-store',
        });
        if (!sent) sendJson(res, 404, { error: 'Invoice PDF file is missing' }, method);
        return;
      }

      if (pathname === '/materials/invoice-demo.pdf' && (method === 'GET' || method === 'HEAD')) {
        const sent = sendFile(res, invoicePdfPath, method, {
          'Content-Disposition': 'inline; filename="invoice-demo.pdf"',
        });
        if (!sent) sendText(res, 404, 'Not found', method);
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' }, method);
        return;
      }

      if (pathname === '/' || /^\/order\/[^/]+\/?$/.test(pathname)) {
        if (!sendFile(res, indexHtmlPath, method, { 'Cache-Control': 'no-cache' })) {
          sendText(res, 404, 'Not found', method);
        }
        return;
      }

      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API endpoint not found' }, method);
        return;
      }

      const filePath = safePublicFile(resolvedPublicDir, pathname);
      if (filePath && filePath !== resolvedPublicDir && sendFile(res, filePath, method)) {
        return;
      }

      sendText(res, 404, 'Not found', method);
    } catch (error) {
      if (
        error instanceof OrderNotFoundError ||
        error instanceof UnknownScenarioError ||
        Number.isInteger(error?.statusCode)
      ) {
        const statusCode = error.statusCode ?? 400;
        sendJson(res, statusCode, { error: error.message }, method);
        return;
      }
      logger.error(error);
      sendJson(res, 500, { error: 'Internal server error' }, method);
    }
  });
}
