const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const contactHandler = require('./api/contact');

const root = path.resolve(__dirname);
const mimeTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp'
};

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function handleContact(req, res) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024) {
      sendJson(res, 413, { message: 'Message is too large.' });
      return;
    }
    chunks.push(chunk);
  }

  const response = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      sendJson(res, this.statusCode, body);
      return this;
    }
  };

  await contactHandler({
    method: req.method,
    headers: req.headers,
    body: Buffer.concat(chunks).toString('utf8')
  }, response);
}

async function handleStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Method not allowed.');
    return;
  }

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Invalid path.');
    return;
  }

  const requestedPath = decodedPath === '/' ? '/index.html' : decodedPath;
  const filePath = path.resolve(root, `.${requestedPath}`);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    res.writeHead(403);
    res.end('Forbidden.');
    return;
  }

  try {
    const stats = await fs.promises.stat(filePath);
    if (!stats.isFile()) {
      res.writeHead(404);
      res.end('Not found.');
      return;
    }

    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stats.size
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') {
      console.error('[dev-server] Static file error:', error);
      res.writeHead(500);
      res.end('Unable to read file.');
      return;
    }
    res.writeHead(404);
    res.end('Not found.');
  }
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400);
    res.end('Invalid request URL.');
    return;
  }

  if (pathname === '/api/contact') {
    try {
      await handleContact(req, res);
    } catch (error) {
      console.error('[dev-server] Contact request failed:', error);
      if (!res.headersSent) {
        sendJson(res, 500, { message: 'Unable to process your message.' });
      }
    }
    return;
  }

  await handleStatic(req, res, pathname);
});

const port = Number(process.env.PORT) || 8000;
server.listen(port, '127.0.0.1', () => {
  console.log(`Portfolio available at http://127.0.0.1:${port}`);
});
