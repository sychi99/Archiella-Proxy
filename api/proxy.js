'use strict';

const http = require('http');
const https = require('https');

const TARGET_URL = process.env.TARGET_URL || 'http://185.181.63.86:27497';
const upstreamBase = new URL(TARGET_URL);
const client = upstreamBase.protocol === 'https:' ? https : http;

module.exports = function handler(req, res) {
  const incoming = new URL(req.url || '/', 'http://localhost');
  const rawPath = incoming.searchParams.get('__path') || '';
  incoming.searchParams.delete('__path');
  const qs = incoming.searchParams.toString();
  const cleanPath = rawPath.replace(/^\/+/, '');
  const forwardPath = `/${cleanPath}${qs ? `?${qs}` : ''}`;
  const target = new URL(forwardPath, upstreamBase);
  const headers = { ...req.headers };
  headers.host = upstreamBase.host;
  headers['x-forwarded-host'] = req.headers.host || '';
  headers['x-forwarded-proto'] = 'https';
  delete headers['content-length'];

  const chunks = [];
  req.on('data', (chunk) => chunks.push(chunk));
  req.on('end', () => {
    const bodyBuf = Buffer.concat(chunks);
    if (bodyBuf.length > 0) {
      headers['content-length'] = String(bodyBuf.length);
    }

    const proxyReq = client.request(
      target,
      {
        method: req.method,
        headers,
        timeout: 15000
      },
      (proxyRes) => {
        const resHeaders = { ...proxyRes.headers };
        delete resHeaders['transfer-encoding'];
        res.writeHead(proxyRes.statusCode || 502, resHeaders);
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

    if (bodyBuf.length > 0) {
      proxyReq.write(bodyBuf);
    }
    proxyReq.end();
  });
};
