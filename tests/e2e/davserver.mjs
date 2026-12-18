// A local HTTPS server that speaks just enough WebDAV (PUT, GET, DELETE, PROPFIND) for the end-to-end
// tests. Its certificate is self-signed: the tests start Chrome with --ignore-certificate-errors.
// Set `cors = false` to make it behave like a server that never heard of CORS.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import https from 'node:https';
import { execFileSync } from 'node:child_process';

export const USER = 'idan';
export const PASSWORD = 'p@ss word';
export const AUTH = `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`;

export async function startDavServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-dav-'));
  const key = path.join(dir, 'key.pem');
  const cert = path.join(dir, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '1',
    '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1'], { stdio: 'ignore' });

  const dav = {
    port: 0,
    cors: true,
    files: new Map(),       // name -> body
    seen: [],               // [{ method, path, auth, origin }]
    reset() { dav.files.clear(); dav.seen.length = 0; dav.cors = true; },
    url: () => `https://localhost:${dav.port}/dav/`,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };

  const server = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (req, res) => {
    const name = decodeURIComponent(req.url.replace(/^\/dav\//, '').split('?')[0]);
    dav.seen.push({ method: req.method, path: req.url, auth: req.headers.authorization, origin: req.headers.origin });
    const headers = dav.cors ? {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'PUT, GET, DELETE, PROPFIND, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Depth',
    } : {};
    if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
    if (req.headers.authorization !== AUTH) { res.writeHead(401, headers); return res.end(); }
    if (req.method === 'PUT') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => { dav.files.set(name, Buffer.concat(chunks).toString('utf8')); res.writeHead(201, headers); res.end(); });
      return undefined;
    }
    if (req.method === 'GET') {
      if (!dav.files.has(name)) { res.writeHead(404, headers); return res.end(); }
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' });
      return res.end(dav.files.get(name));
    }
    if (req.method === 'DELETE') { dav.files.delete(name); res.writeHead(204, headers); return res.end(); }
    if (req.method === 'PROPFIND') {
      // one hostile entry, which the extension must never request
      const hrefs = ['/dav/', ...[...dav.files.keys()].map((n) => `/dav/${encodeURIComponent(n)}`), '/dav/%2e%2e%2fsecret.json'];
      res.writeHead(207, { ...headers, 'Content-Type': 'application/xml' });
      return res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${hrefs.map((h) => `<d:response><d:href>${h}</d:href></d:response>`).join('')}</d:multistatus>`);
    }
    res.writeHead(405, headers);
    return res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  dav.port = server.address().port;
  return dav;
}
