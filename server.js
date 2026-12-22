'use strict';

const http = require('http');
const https = require('https');

const PORT = Number(process.env.PORT || 8080);
const TARGET_URL = process.env.TARGET_URL || 'http://185.181.63.86:27497';
const upstreamBase = new URL(TARGET_URL);
const client = upstreamBase.protocol === 'https:' ? https : http;

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ok');
    return;
  }

  const target = new URL(req.url, upstreamBase);
  const headers = { ...req.headers };
  headers.host = upstreamBase.host;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'https';

  const proxyReq = client.request(
    target,
    {
      method: req.method,
      headers,
      timeout: 15000
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    }
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    if (!res.headersSent) {
      res.writeHead(504, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Upstream VPS timeout');
    }
  });

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Upstream VPS unreachable');
    }
  });

  req.pipe(proxyReq, { end: true });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Reverse proxy listening on :${PORT} -> ${TARGET_URL}`);
});
