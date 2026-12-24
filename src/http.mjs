import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createHmac, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { makeLikeAdmin } from './likeadmin.mjs';
import { makeMcpServer } from './mcp-server.mjs';
import { makeRenderJobs } from './render-jobs.mjs';
import { makeWorkflow } from './workflow.mjs';
import { makeBudget } from './budget.mjs';
import { localEnvironment, mediaOrigins, root } from './runtime.mjs';

function jsonError(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32000, message } }));
}

export function makeHttpServer({ publicUrl, workDir, namespaceKey, origins, fetchImpl = fetch }) {
  const base = new URL(publicUrl);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  if ((base.protocol !== 'https:' && !(loopback && base.protocol === 'http:')) ||
      base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('KOUBO_PUBLIC_URL 应为 HTTPS 根地址。仅回环测试允许 HTTP。');
  }
  if (!namespaceKey || Buffer.byteLength(namespaceKey) < 32) throw new Error('请设置独立的 KOUBO_ACCOUNT_NAMESPACE_KEY，至少 32 字节。');
  const tickets = new Map();
  const slots = { active: 0, limit: 2 };

  function outputLink(path, kind, accountDir) {
    const within = relative(accountDir, resolve(path));
    if (!within || within === '..' || within.startsWith('..' + sep) || isAbsolute(within)) throw new Error('成片路径无效。');
    for (const [key, value] of tickets) if (value.expiry <= Date.now()) tickets.delete(key);
    if (tickets.size >= 1024) tickets.delete(tickets.keys().next().value);
    const token = randomBytes(24).toString('base64url');
    const file = kind === 'video' ? 'koubo.mp4' : 'cover.jpg';
    tickets.set(token, { path, file, expiry: Date.now() + 30 * 60_000 });
    return new URL(`/files/${token}/${file}`, base).href;
  }

  async function sendFile(res, token, filename) {
    const ticket = tickets.get(token);
    if (!ticket || ticket.expiry <= Date.now() || filename !== ticket.file) return jsonError(res, 404, '下载链接已失效。');
    const details = await stat(ticket.path);
    if (!details.isFile()) return jsonError(res, 404, '文件已失效。');
    res.writeHead(200, {
      'Content-Type': filename === 'koubo.mp4' ? 'video/mp4' : 'image/jpeg',
      'Content-Length': details.size,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    await pipeline(createReadStream(ticket.path), res);
  }

  async function serve(req, res) {
    const url = new URL(req.url, base);
    if (req.method === 'GET' && url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      return res.end('ok');
    }
    const fileRoute = /^\/files\/([A-Za-z0-9_-]{32})\/(koubo\.mp4|cover\.jpg)$/.exec(url.pathname);
    if (req.method === 'GET' && fileRoute) return sendFile(res, fileRoute[1], fileRoute[2]);
    if (url.pathname !== '/mcp') return jsonError(res, 404, '未知路径。');
    if (req.headers.origin && req.headers.origin !== base.origin) return jsonError(res, 403, '不允许此 Origin。');
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return jsonError(res, 405, '使用 MCP Streamable HTTP POST。');
    }

    const key = /^Bearer ([^\s,]{1,4096})$/i.exec(req.headers.authorization ?? '')?.[1];
    const api = key && makeLikeAdmin({ key, mediaOrigins: origins, fetchImpl });
    if (!api || !await api.account().catch(() => null)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="LikeAdmin"');
      return jsonError(res, 401, '请使用本人的有效 LikeAdmin API Key。');
    }

    // A different API key cannot enumerate, modify, or download this account's projects.
    const account = createHmac('sha256', namespaceKey).update(key).digest('hex');
    const accountDir = resolve(workDir, account);
    const budget = makeBudget({ workDir: accountDir });
    const workflow = makeWorkflow({ api, workDir: accountDir, budget, validateMedia: api.approvedMedia });
    const renderJobs = makeRenderJobs({ root, workDir: accountDir, slots });
    const mcp = makeMcpServer({
      root, workDir: accountDir, workflow, api, renderJobs, budget,
      getOutput: (path, kind) => outputLink(path, kind, accountDir),
    });
    const transport = new StreamableHTTPServerTransport({ enableJsonResponse: true });
    await mcp.connect(transport);
    try {
      await transport.handleRequest(req, res);
    } finally {
      await mcp.close();
    }
  }

  return createServer((req, res) => {
    serve(req, res).catch(() => {
      if (!res.headersSent) jsonError(res, 500, '服务暂时不可用。');
      else if (!res.writableEnded) res.destroy();
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  localEnvironment();
  const port = Number(process.env.KOUBO_PORT || 8787);
  const host = process.env.KOUBO_HOST || '127.0.0.1';
  const server = makeHttpServer({
    publicUrl: process.env.KOUBO_PUBLIC_URL || `http://127.0.0.1:${port}`,
    workDir: resolve(root, process.env.KOUBO_HTTP_WORK_DIR || 'http-projects'),
    namespaceKey: process.env.KOUBO_ACCOUNT_NAMESPACE_KEY,
    origins: mediaOrigins(),
  });
  server.listen(port, host, () => process.stdout.write(`LikeAdmin MCP listening on ${host}:${port}\n`));
}
