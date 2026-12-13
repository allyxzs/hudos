import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = Number(process.env.PORT || 4177);
const HOST = process.env.HOST || '127.0.0.1';
const API_KEY = process.env.HUDOS_API_KEY || '';
const CORS_ORIGINS = (process.env.HUDOS_CORS_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean);
const MAX_BODY = 16_384;
const clients = new Set();
const states = new Map();
let eventNumber = 0;
let cpuLast = process.cpuUsage();
let timeLast = process.hrtime.bigint();
let processCpu = 0;

const agentCatalog = [
  { id: 'atlas', name: 'ATLAS', role: 'REASONING', color: '#b79aff', state: 'standby', load: 0.08 },
  { id: 'relay', name: 'RELAY', role: 'ROUTING', color: '#5dd8ff', state: 'standby', load: 0.03 },
  { id: 'morrow', name: 'MORROW', role: 'MEMORY', color: '#f5a27a', state: 'standby', load: 0.02 },
];

const nowISO = () => new Date().toISOString();
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function metrics() {
  const total = os.totalmem();
  const free = os.freemem();
  const cpus = os.cpus().length || 1;
  const load = os.loadavg?.()[0] || 0;
  return {
    at: nowISO(),
    host: os.hostname(),
    platform: process.platform,
    uptime: Math.floor(os.uptime()),
    cpu: Math.round(clamp((load / cpus) * 100, 0, 100) * 10) / 10,
    process_cpu: Math.round(processCpu * 10) / 10,
    load_average: Number(load.toFixed(2)),
    cores: cpus,
    memory: { total: total, used: total - free, free, percent: Math.round(((total - free) / total) * 1000) / 10 },
    process: { pid: process.pid, rss: process.memoryUsage().rss, heap: process.memoryUsage().heapUsed },
    agents: [...states.values()].filter(x => x.state === 'working').length,
  };
}

function currentAgents() {
  return agentCatalog.map(agent => ({ ...agent, ...(states.get(agent.id) || {}) }));
}

function emit(event) {
  const payload = JSON.stringify(event);
  for (const client of clients) {
    if (client.destroyed || !client.writable) { clients.delete(client); continue; }
    try { client.write(frame(payload)); } catch { clients.delete(client); }
  }
}

function flow({ kind = 'command', source = 'terminal', label = 'Command', intensity = 0.35, tokens = 0, phase = 'pulse' } = {}) {
  const event = {
    type: 'flow', id: ++eventNumber, at: nowISO(), kind,
    source: String(source).slice(0, 80), label: String(label).slice(0, 160),
    intensity: clamp(Number(intensity) || 0, 0.04, 1), tokens: clamp(Number(tokens) || 0, 0, 200_000), phase,
  };
  emit(event);
  return event;
}

function commandResult(command, output, extra = {}) {
  return { type: 'command_result', command, output, at: nowISO(), ...extra };
}

function runCommand(raw, socket) {
  const command = String(raw || '').trim().slice(0, 240);
  const [verb, ...rest] = command.split(/\s+/);
  const arg = rest.join(' ');
  if (!command) return commandResult(command, '');
  flow({ kind: 'command', source: 'hud/terminal', label: command, intensity: clamp(0.2 + command.length / 80, 0.18, 0.72), tokens: Math.ceil(command.length / 4) });

  if (verb === 'help') return commandResult(command, [
    'HUD-OS / restricted console',
    'help                  list built-in commands',
    'clear                 clear the local transcript',
    'whoami                identify this HUD session',
    'sysinfo               read host and runtime metrics',
    'processes             inspect the HUD process',
    'agents                list connected demo agents',
    'agent <id> <task>     dispatch a visual agent task',
    'api metrics           read the local metrics endpoint',
    'pulse [level]         inject a test wave (0.1—1)',
    'echo <text>           write a local note',
  ].join('\n'));
  if (verb === 'clear') return commandResult(command, '', { clear: true });
  if (verb === 'whoami') return commandResult(command, `hud@${os.hostname()}  ·  local console  ·  session ${process.pid}`);
  if (verb === 'time' || verb === 'date') return commandResult(command, new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full', timeStyle: 'medium' }).format(new Date()));
  if (verb === 'sysinfo') {
    const m = metrics();
    return commandResult(command, [`HOST       ${m.host}`, `PLATFORM   ${m.platform} / ${os.arch()}`, `CORES      ${m.cores}`, `CPU LOAD   ${m.cpu}% · load ${m.load_average}`, `MEMORY     ${(m.memory.used / 1e9).toFixed(2)} / ${(m.memory.total / 1e9).toFixed(2)} GB`, `UPTIME     ${Math.floor(m.uptime / 3600)}h ${Math.floor(m.uptime % 3600 / 60)}m`].join('\n'));
  }
  if (verb === 'processes') {
    const m = metrics();
    return commandResult(command, `PID ${m.process.pid}  node / HUD-OS\nRSS ${(m.process.rss / 1e6).toFixed(1)} MB  ·  heap ${(m.process.heap / 1e6).toFixed(1)} MB\nCPU ${m.process_cpu}% of one core  ·  live sample`);
  }
  if (verb === 'agents') return commandResult(command, currentAgents().map(a => `${a.id.padEnd(8)} ${a.role.padEnd(10)} ${a.state.toUpperCase().padEnd(10)} ${Math.round(a.load * 100)}%`).join('\n'));
  if (verb === 'echo') return commandResult(command, arg || '');
  if (verb === 'pulse') {
    const level = Number(rest[0] || 0.7);
    if (!Number.isFinite(level) || level < 0.1 || level > 1) return commandResult(command, 'Use um nível entre 0.1 e 1.0.');
    flow({ kind: 'api', source: 'manual/pulse', label: 'Test pulse', intensity: level, tokens: Math.round(level * 1800) });
    return commandResult(command, `Pulse injected at ${(level * 100).toFixed(0)}% intensity.`);
  }
  if (verb === 'api' && rest[0] === 'metrics') return commandResult(command, JSON.stringify(metrics(), null, 2));
  if (verb === 'agent') {
    const [id, ...taskParts] = rest;
    const agent = agentCatalog.find(x => x.id === id);
    const task = taskParts.join(' ').trim();
    if (!agent || !task) return commandResult(command, 'Usage: agent <atlas|relay|morrow> <short task>');
    if (task.length > 150) return commandResult(command, 'Keep the task under 150 characters.');
    const tokens = Math.max(12, Math.ceil(task.length * 1.8));
    states.set(id, { state: 'working', load: 0.35 + Math.random() * 0.6, task: task.slice(0, 52) });
    flow({ kind: 'agent', source: `agent/${id}`, label: task, intensity: 0.45 + Math.random() * 0.5, tokens, phase: 'start' });
    setTimeout(() => {
      states.set(id, { state: 'standby', load: 0.02 + Math.random() * 0.08, task: '' });
      flow({ kind: 'agent', source: `agent/${id}`, label: `${agent.name} completed`, intensity: 0.28, tokens: Math.max(4, Math.round(tokens * 0.62)), phase: 'complete' });
      emit({ type: 'agent_update', agents: currentAgents(), at: nowISO() });
    }, 1800 + Math.random() * 1300);
    emit({ type: 'agent_update', agents: currentAgents(), at: nowISO() });
    return commandResult(command, `${agent.name} accepted the task. Visual telemetry is simulated; no model was called.`, { queued: true });
  }
  return commandResult(command, `Unknown command: ${verb}. Type "help" for the local command set.`);
}

function frame(text, opcode = 0x1) {
  const payload = Buffer.from(text);
  let header;
  if (payload.length < 126) { header = Buffer.alloc(2); header[1] = payload.length; }
  else if (payload.length < 65_536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(payload.length, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
  header[0] = 0x80 | opcode;
  return Buffer.concat([header, payload]);
}

function attachWebSocket(request, socket) {
  const key = request.headers['sec-websocket-key'];
  if (!key || request.headers.upgrade?.toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  clients.add(socket);
  socket.write(frame(JSON.stringify({ type: 'hello', at: nowISO(), metrics: metrics(), agents: currentAgents() })));
  let incoming = Buffer.alloc(0);
  let rateCount = 0;
  let rateStart = Date.now();
  socket.on('data', chunk => {
    incoming = Buffer.concat([incoming, chunk]);
    if (incoming.length > 65_536) { socket.destroy(); clients.delete(socket); return; }
    while (incoming.length >= 2) {
      const first = incoming[0], second = incoming[1];
      let length = second & 0x7f, offset = 2;
      if (length === 126) { if (incoming.length < 4) return; length = incoming.readUInt16BE(2); offset = 4; }
      else if (length === 127) { socket.destroy(); clients.delete(socket); return; }
      const masked = (second & 0x80) !== 0;
      if (!masked || length > MAX_BODY) { socket.destroy(); clients.delete(socket); return; }
      if (incoming.length < offset + 4 + length) return;
      const mask = incoming.subarray(offset, offset + 4); offset += 4;
      const payload = Buffer.from(incoming.subarray(offset, offset + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      incoming = incoming.subarray(offset + length);
      const opcode = first & 0x0f;
      if (opcode === 0x8) { socket.end(frame('', 0x8)); clients.delete(socket); return; }
      if (opcode === 0x9) { socket.write(frame(payload.toString(), 0xA)); continue; }
      if (opcode !== 0x1) continue;
      if (Date.now() - rateStart > 30_000) { rateStart = Date.now(); rateCount = 0; }
      if (++rateCount > 40) { socket.write(frame(JSON.stringify(commandResult('', 'Command rate limit reached.')))); continue; }
      try {
        const message = JSON.parse(payload.toString());
        if (message.type === 'command') socket.write(frame(JSON.stringify(runCommand(message.command, socket))));
      } catch { socket.write(frame(JSON.stringify(commandResult('', 'Invalid message.')))); }
    }
  });
  socket.on('close', () => clients.delete(socket));
  socket.on('error', () => clients.delete(socket));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0; let tooLarge = false; const chunks = [];
    request.on('data', chunk => { size += chunk.length; if (size > MAX_BODY) { tooLarge = true; chunks.length = 0; } else if (!tooLarge) chunks.push(chunk); });
    request.on('end', () => tooLarge ? reject(new Error('BODY_TOO_LARGE')) : resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

function json(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.json': 'application/json; charset=utf-8' };

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const origin = request.headers.origin;
  const corsOrigin = CORS_ORIGINS.includes('*') ? '*' : (origin && CORS_ORIGINS.includes(origin) ? origin : '');
  if (corsOrigin) {
    response.setHeader('access-control-allow-origin', corsOrigin);
    response.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    response.setHeader('access-control-allow-headers', 'Content-Type, Authorization');
    response.setHeader('vary', 'Origin');
  }
  const headers = {
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'",
  };
  if (request.method === 'OPTIONS') { response.writeHead(corsOrigin ? 204 : 403, headers); response.end(); return; }
  if (url.pathname === '/api/health' && request.method === 'GET') { json(response, 200, { status: 'ok', service: 'HUD-OS', version: '1.0.0', websocket: '/stream' }); return; }
  if (url.pathname === '/api/metrics' && request.method === 'GET') { json(response, 200, metrics()); return; }
  if (url.pathname === '/api/agents' && request.method === 'GET') { json(response, 200, { agents: currentAgents() }); return; }
  if (url.pathname === '/api/events' && request.method === 'POST') {
    if (API_KEY && request.headers.authorization !== `Bearer ${API_KEY}`) { json(response, 401, { error: 'Unauthorized' }); return; }
    try {
      const body = JSON.parse(await readBody(request));
      const allowed = ['agent', 'api', 'process', 'command'];
      if (!allowed.includes(body.kind) || typeof body.label !== 'string' || body.label.length > 160) { json(response, 400, { error: 'Expected kind and a label up to 160 characters.' }); return; }
      const event = flow({ kind: body.kind, source: typeof body.source === 'string' ? body.source : 'external/api', label: body.label, intensity: body.intensity ?? 0.45, tokens: body.tokens ?? 0, phase: body.phase || 'pulse' });
      json(response, 202, { accepted: true, id: event.id, at: event.at });
    } catch (error) { json(response, error.message === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.message === 'BODY_TOO_LARGE' ? 'Payload too large.' : 'Invalid JSON body.' }); }
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') { json(response, 405, { error: 'Method not allowed.' }); return; }
  let relative;
  try { relative = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1)); }
  catch { json(response, 400, { error: 'Invalid path.' }); return; }
  const file = path.resolve(PUBLIC, relative);
  if (!file.startsWith(`${PUBLIC}${path.sep}`)) { response.writeHead(403, headers); response.end(); return; }
  try {
    const data = await import('node:fs/promises').then(fs => fs.readFile(file));
    response.writeHead(200, { ...headers, 'content-type': mime[path.extname(file)] || 'application/octet-stream', 'content-length': data.length, 'cache-control': path.basename(file) === 'index.html' ? 'no-store' : 'public, max-age=300' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch { response.writeHead(404, headers); response.end('Not found'); }
});

server.on('upgrade', (request, socket) => {
  const url = new URL(request.url, 'http://localhost');
  if (url.pathname !== '/stream') { socket.destroy(); return; }
  attachWebSocket(request, socket);
});

setInterval(() => {
  const now = process.hrtime.bigint();
  const usage = process.cpuUsage(cpuLast);
  const elapsedMicros = Number(now - timeLast) / 1000;
  processCpu = elapsedMicros > 0 ? (usage.user + usage.system) / elapsedMicros * 100 : 0;
  cpuLast = process.cpuUsage(); timeLast = now;
  emit({ type: 'metric', data: metrics() });
}, 1000).unref();

server.listen(PORT, HOST, () => {
  console.log(`HUD-OS listening on http://${HOST}:${PORT}`);
  if (HOST === '0.0.0.0' && !API_KEY) console.warn('Warning: set HUDOS_API_KEY before accepting external telemetry on a public network.');
});

function stop() { for (const socket of clients) socket.end(frame('', 0x8)); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 1500).unref(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
