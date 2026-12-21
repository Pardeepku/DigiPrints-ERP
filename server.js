import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const app = express();
const PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const distDir = path.resolve(import.meta.dirname, 'dist');
const indexHtml = path.join(distDir, 'index.html');

app.disable('x-powered-by');

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Block direct requests to hidden files/directories (e.g., .env, .git, .htaccess)
app.use((req, res, next) => {
  if (/(^|\/)\./.test(req.path)) {
    res.status(403).type('text/plain').send('Forbidden');
    return;
  }
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use(
  express.static(distDir, {
    index: false,
    dotfiles: 'ignore',
    maxAge: '7d',
    immutable: false,
  })
);

app.get('*', (req, res) => {
  if (!fs.existsSync(indexHtml)) {
    res.status(503).type('text/plain').send('Application build not found. Run "npm run build" first.');
    return;
  }
  if (req.path.startsWith('/assets/') || path.extname(req.path)) {
    res.status(404).type('text/plain').send('Not Found');
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(indexHtml);
});

app.listen(PORT, HOST, () => {
  console.log(`Digi Prints ERP running at http://${HOST}:${PORT}`);
});
