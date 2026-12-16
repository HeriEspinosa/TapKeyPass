/**
 * Servidor HTTP local de Sandbox de pruebas para TapKeyPass (cero dependencias externas).
 * Autor: Ing. Heri Espinosa
 *
 * Expone seis escenarios reales para probar y grabar la extensión MV3:
 * - /login       : Inicio de sesión clásico con valores sucios pre-llenados + monitor de eventos.
 * - /register    : Formulario de registro (correo + contraseña + confirmación).
 * - /shadow-dom  : Web Component con Shadow DOM abierto.
 * - /phishing    : Sitio clonado para comprobar el bloqueo anti-phishing.
 * - /otp         : Segundo paso con campo de código 2FA (Fase 5).
 * - /passkey     : Sitio WebAuthn mínimo que crea y verifica llaves de acceso (Fase 5b).
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = resolve(fileURLToPath(new URL('./public', import.meta.url)));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

const ROUTE_FILES = {
  '/': 'login.html',
  '/login': 'login.html',
  '/register': 'register.html',
  '/shadow-dom': 'shadow-dom.html',
  '/phishing': 'phishing.html',
  '/otp': 'otp.html',
  '/passkey': 'passkey.html',
};

export function createSandboxServer() {
  return createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    const mappedHtml = ROUTE_FILES[pathname];
    const safeRelative = mappedHtml ?? pathname.replace(/^\/+/, '');
    if (safeRelative.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Ruta inválida');
      return;
    }

    const fullPath = resolve(PUBLIC_DIR, safeRelative);
    if (!fullPath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acceso denegado');
      return;
    }

    try {
      const content = await readFile(fullPath);
      const ext = extname(fullPath);
      res.writeHead(200, {
        'Content-Type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Recurso no encontrado');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env['SANDBOX_PORT'] ?? '4177');
  const server = createSandboxServer();
  server.listen(port, '127.0.0.1', () => {
    console.info(`TapKeyPass Sandbox activo en http://127.0.0.1:${port}/login`);
  });
}
