#!/usr/bin/env node
/**
 * Деплой прототипа на бесплатный Render Web Service через публичный API.
 *
 * 1. Зарегистрируйтесь на https://render.com (вход через GitHub, карта не нужна).
 * 2. Account Settings -> API Keys -> Create API Key.
 * 3. Вставьте ключ в .env (RENDER_API_KEY=...) и запустите: npm run deploy
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, '.env');
const API_BASE = 'https://api.render.com/v1';

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const withoutExport = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = withoutExport.indexOf('=');
    if (eqIndex === -1) continue;
    const key = withoutExport.slice(0, eqIndex).trim();
    let value = withoutExport.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

const fileEnv = parseEnvFile(envPath);
const config = {
  apiKey: process.env.RENDER_API_KEY || fileEnv.RENDER_API_KEY || '',
  ownerId: process.env.RENDER_OWNER_ID || fileEnv.RENDER_OWNER_ID || '',
  region: process.env.RENDER_REGION || fileEnv.RENDER_REGION || 'frankfurt',
  serviceName: process.env.RENDER_SERVICE_NAME || fileEnv.RENDER_SERVICE_NAME || 'cabinet-prototype',
  repo: process.env.RENDER_REPO || fileEnv.RENDER_REPO || 'https://github.com/donttouchmyspagget420/cabinet',
  branch: process.env.RENDER_BRANCH || fileEnv.RENDER_BRANCH || 'main',
  nodeVersion: process.env.NODE_VERSION || '24.24.0',
  timeoutMs: Number(process.env.DEPLOY_TIMEOUT_MS || 8 * 60 * 1000),
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function renderApi(method, endpoint, body) {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const message =
      (data && typeof data === 'object' && (data.message || data.error)) ||
      (typeof data === 'string' ? data : JSON.stringify(data));
    const error = new Error(`Render API ${response.status}: ${message}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function buildServicePayload(ownerId) {
  return {
    type: 'web_service',
    name: config.serviceName,
    ownerId,
    repo: config.repo,
    branch: config.branch,
    autoDeployTrigger: 'commit',
    envVars: [
      { key: 'NODE_VERSION', value: config.nodeVersion },
    ],
    serviceDetails: {
      runtime: 'node',
      plan: 'free',
      region: config.region,
      healthCheckPath: '/api/health',
      envSpecificDetails: {
        buildCommand: 'npm install --omit=dev',
        startCommand: 'node server.js',
      },
    },
  };
}

async function resolveOwner() {
  if (config.ownerId) {
    return { id: config.ownerId, name: 'из RENDER_OWNER_ID', email: '' };
  }
  const payload = await renderApi('GET', '/owners?limit=100');
  const owners = (payload || []).map((item) => item.owner ?? item).filter(Boolean);
  if (owners.length === 0) {
    throw new Error('API-ключ не видит ни одного workspace Render.');
  }
  if (owners.length > 1) {
    console.log('Доступные workspace:');
    for (const owner of owners) {
      console.log(`  - ${owner.id} (${owner.name}, ${owner.email})`);
    }
    console.log(`Использую первый: ${owners[0].id}. При необходимости задайте RENDER_OWNER_ID в .env.`);
  }
  return owners[0];
}

async function findExistingService(ownerId) {
  const query = new URLSearchParams({
    name: config.serviceName,
    ownerId,
    limit: '100',
    includePreviews: 'false',
  });
  const payload = await renderApi('GET', `/services?${query.toString()}`);
  const services = (payload || [])
    .map((item) => item.service ?? item)
    .filter((service) => service && service.name === config.serviceName && service.type === 'web_service');
  return services[0] ?? null;
}

async function waitForHealth(baseUrl) {
  const deadline = Date.now() + config.timeoutMs;
  const startedAt = Date.now();
  let lastLogAt = 0;
  let lastError = 'сервис ещё не ответил';

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) {
        const body = await response.json().catch(() => ({}));
        if (body.status === 'ok') return;
      }
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error?.cause?.code || error?.message || 'нет соединения';
    }

    const elapsed = Math.round((Date.now() - startedAt) / 1000);
    if (Date.now() - lastLogAt >= 15_000) {
      console.log(`  ...ждём запуск (${elapsed} с): ${lastError}`);
      lastLogAt = Date.now();
    }
    await sleep(5_000);
  }

  throw new Error(`Сервис не стал доступен за ${Math.round(config.timeoutMs / 1000)} с (${lastError}).`);
}

async function verifyDemo(baseUrl) {
  const orderResponse = await fetch(`${baseUrl}/api/orders/853933`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!orderResponse.ok) {
    throw new Error(`GET /api/orders/853933 вернул HTTP ${orderResponse.status}`);
  }
  const order = await orderResponse.json();
  if (order.totalKopecks !== 13178600 || order.matchedCount !== 9 || order.totalCount !== 10) {
    throw new Error('Данные заявки не совпали с ожидаемыми (9 из 10, 131 786 ₽).');
  }
  const invoiceResponse = await fetch(`${baseUrl}/api/orders/853933/invoice`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!invoiceResponse.ok) {
    throw new Error(`GET /api/orders/853933/invoice вернул HTTP ${invoiceResponse.status}`);
  }
  const pdf = Buffer.from(await invoiceResponse.arrayBuffer());
  if (pdf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Скачанный файл счёта не является PDF.');
  }
  return { order, pdfBytes: pdf.length };
}

async function main() {
  if (!config.apiKey) {
    console.error('Не найден RENDER_API_KEY.');
    console.error('1. Зарегистрируйтесь на https://render.com (вход через GitHub, карта не нужна).');
    console.error('2. Account Settings -> API Keys -> Create API Key.');
    console.error('3. Вставьте ключ в .env: RENDER_API_KEY=rnd_...');
    console.error('4. Запустите: npm run deploy');
    process.exit(1);
  }

  console.log('Render: определяю workspace...');
  const owner = await resolveOwner();
  console.log(`Workspace: ${owner.name}${owner.email ? ` <${owner.email}>` : ''} (${owner.id})`);

  console.log(`Render: ищу сервис «${config.serviceName}»...`);
  const existing = await findExistingService(owner.id);

  let service;
  let deployId;
  if (existing) {
    console.log(`Сервис уже существует (${existing.id}), обновляю переменные и запускаю деплой...`);
    await renderApi('PUT', `/services/${existing.id}/env-vars`, [
      { key: 'NODE_VERSION', value: config.nodeVersion },
    ]);
    const deploy = await renderApi('POST', `/services/${existing.id}/deploys`, {
      clearCache: 'do_not_clear',
    });
    service = existing;
    deployId = deploy?.id;
  } else {
    console.log('Render: создаю бесплатный web service (plan: free, runtime: node)...');
    const created = await renderApi('POST', '/services', buildServicePayload(owner.id));
    service = created.service;
    deployId = created.deployId;
  }

  const baseUrl = (service.serviceDetails?.url || `https://${service.slug}.onrender.com`).replace(/\/+$/, '');
  const dashboardUrl = service.dashboardUrl || `https://dashboard.render.com/web/${service.id}`;

  console.log(`Сервис: ${service.name} (${service.id})`);
  console.log(`Deploy ID: ${deployId ?? 'запущен'}`);
  console.log(`URL: ${baseUrl}`);
  console.log('Ожидаю сборку и запуск (первый деплой Render может занять 1–3 минуты)...');

  await waitForHealth(baseUrl);
  console.log('Сервис отвечает на /api/health, проверяю заявку и счёт...');
  const { pdfBytes } = await verifyDemo(baseUrl);

  console.log('');
  console.log('Готово! Демо опубликовано:');
  console.log(`  Демо:      ${baseUrl}`);
  console.log(`  Dashboard: ${dashboardUrl}`);
  console.log(`  Репозиторий: ${config.repo}`);
  console.log(`  Проверка:  заявка 853933 — 9 из 10 позиций, итог 131 786 ₽, PDF-счёт скачивается (${pdfBytes} байт).`);
  console.log('');
  console.log('На бесплатном плане Render сервис засыпает после ~15 минут простоя:');
  console.log('первый запрос после сна может открываться 30–60 секунд. Это ограничение free-плана.');
}

main().catch((error) => {
  console.error('');
  console.error(`Ошибка деплоя: ${error.message}`);
  if (error.status === 401) {
    console.error('Проверьте RENDER_API_KEY в .env — ключ не принят Render.');
  } else if (error.status === 403) {
    console.error('У API-ключа недостаточно прав. Создайте ключ с полным доступом в Render Dashboard.');
  } else if (error.status === 409) {
    console.error('Конфликт имени сервиса: возможно, сервис с таким именем уже есть в другом workspace.');
  }
  process.exit(1);
});
