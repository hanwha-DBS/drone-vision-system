/**
 * Web server service: serves the built UI (out/renderer) to the desktop apps.
 *
 *   npm run build && npm run build:web-server
 *   npm run web                       (or: make web)
 *
 * Config: configs/web.yaml (or $WEB_CONFIG); $WEB_HOST / $WEB_PORT override.
 * It only serves static files — the UI talks to its own desktop app over IPC,
 * and the desktop app talks to the engine. Nothing here touches the engine.
 */
import { createHash, X509Certificate } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, realpathSync, promises as fs } from 'node:fs';
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { extname, isAbsolute, join, normalize, resolve, sep } from 'node:path';
import { parse } from 'yaml';

// Compiled to out/web-server/index.js → repo root is two levels up.
const REPO_ROOT = resolve(__dirname, '..', '..');

interface WebConfig {
    host: string;
    port: number;
    root: string;
    tls: { cert: string; key: string };
    /** Client IPs / IPv4 CIDRs allowed to fetch the UI. Empty = everyone. */
    allow: string[];
}

const DEFAULTS: WebConfig = {
    host: '0.0.0.0',
    port: 8080,
    root: 'out/renderer',
    tls: { cert: '', key: '' },
    allow: [],
};

const fromRepo = (p: string) => (isAbsolute(p) ? p : join(REPO_ROOT, p));

function loadConfig(): WebConfig {
    const path = fromRepo(process.env.WEB_CONFIG || 'configs/web.yaml');
    let raw: Record<string, unknown> = {};
    if (existsSync(path)) {
        raw = (parse(readFileSync(path, 'utf8')) as Record<string, unknown>) ?? {};
        console.log(`[web] config: ${path}`);
    } else {
        console.log(`[web] no ${path}; using defaults`);
    }
    const tls = (raw.tls as Record<string, unknown>) ?? {};
    const cfg: WebConfig = {
        host: String(raw.host ?? DEFAULTS.host),
        port: Number(raw.port ?? DEFAULTS.port),
        root: String(raw.root ?? DEFAULTS.root),
        tls: { cert: String(tls.cert ?? ''), key: String(tls.key ?? '') },
        allow: Array.isArray(raw.allow) ? raw.allow.map(String) : [],
    };
    if (process.env.WEB_HOST) cfg.host = process.env.WEB_HOST;
    if (process.env.WEB_PORT) cfg.port = Number(process.env.WEB_PORT);
    return cfg;
}

// Must match the <meta> CSP in src/renderer/index.html (frame-ancestors only
// works as a header). media: is the desktop app's protocol for local files.
const CSP = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: media:",
    "media-src 'self' blob: media:",
    "font-src 'self' data:",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    "frame-ancestors 'none'",
].join('; ');

const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.map': 'application/json; charset=utf-8',
};

// ---- client allowlist ----
function ipv4ToInt(ip: string): number | null {
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
    if (!m) return null;
    const parts = m.slice(1).map(Number);
    if (parts.some((n) => n > 255)) return null;
    return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function makeAllowCheck(rules: string[]): (ip: string) => boolean {
    if (rules.length === 0) return () => true;
    return (rawIp) => {
        const ip = rawIp.replace(/^::ffff:/, '');
        if (ip === '127.0.0.1' || ip === '::1') return true; // local health checks
        return rules.some((rule) => {
            const [base, bitsText] = rule.split('/');
            if (bitsText === undefined) return base === ip;
            const a = ipv4ToInt(ip);
            const b = ipv4ToInt(base);
            const bits = Number(bitsText);
            if (a === null || b === null || !(bits >= 0 && bits <= 32)) return false;
            const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
            return (a & mask) === (b & mask);
        });
    };
}

function send(res: ServerResponse, status: number, body: string): void {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(body);
}

function main(): void {
    const cfg = loadConfig();
    const configuredRoot = resolve(fromRepo(cfg.root));
    if (!existsSync(join(configuredRoot, 'index.html'))) {
        console.error(`[web] ${configuredRoot}/index.html not found — run "npm run build" first`);
        process.exit(1);
    }
    const root = realpathSync(configuredRoot);
    let version = '?';
    try {
        version = JSON.parse(readFileSync(join(root, 'version.json'), 'utf8')).app;
    } catch {
        console.warn('[web] version.json missing — desktop apps will refuse this UI. Rebuild with "npm run build".');
    }
    const allowed = makeAllowCheck(cfg.allow);

    async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const ip = req.socket.remoteAddress ?? '';
        if (!allowed(ip)) {
            console.warn(`[web] denied ${ip} ${req.url}`);
            send(res, 403, 'forbidden');
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            res.setHeader('Allow', 'GET, HEAD');
            send(res, 405, 'method not allowed');
            return;
        }

        const common = {
            'Content-Security-Policy': CSP,
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Referrer-Policy': 'no-referrer',
            'Cross-Origin-Opener-Policy': 'same-origin',
            'Cross-Origin-Resource-Policy': 'same-origin',
            ...(cfg.tls.cert ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
        };

        let pathname: string;
        try {
            pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
        } catch {
            send(res, 400, 'bad request');
            return;
        }
        if (pathname === '/healthz') {
            res.writeHead(200, { ...common, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
            res.end(JSON.stringify({ status: 'ok', version }));
            return;
        }
        if (pathname.includes('\0')) {
            send(res, 400, 'bad request');
            return;
        }
        if (pathname.endsWith('/')) pathname += 'index.html';

        // Resolve inside root only — no ../ escapes, no symlink tricks.
        const target = resolve(root, '.' + normalize(pathname));
        if (target !== root && !target.startsWith(root + sep)) {
            send(res, 403, 'forbidden');
            return;
        }
        let stat;
        let real: string;
        try {
            real = await fs.realpath(target);
            if (!real.startsWith(root + sep)) throw new Error('outside root');
            stat = await fs.stat(real);
            if (!stat.isFile()) throw new Error('not a file');
        } catch {
            send(res, 404, 'not found');
            return;
        }

        const ext = extname(target).toLowerCase();
        // Vite fingerprints everything under assets/ → cache forever. The
        // entry page and version.json must always be revalidated so a
        // redeploy reaches desktops on their next launch.
        const immutable = pathname.startsWith('/assets/');
        res.writeHead(200, {
            ...common,
            'Content-Type': MIME[ext] ?? 'application/octet-stream',
            'Content-Length': stat.size,
            'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
            'Last-Modified': stat.mtime.toUTCString(),
        });
        if (req.method === 'HEAD') {
            res.end();
            return;
        }
        createReadStream(real).on('error', () => res.destroy()).pipe(res);
    }

    const onRequest = (req: IncomingMessage, res: ServerResponse) => {
        handler(req, res).catch((err) => {
            console.error('[web] error:', err);
            if (!res.headersSent) send(res, 500, 'internal error');
        });
    };

    let server;
    let scheme = 'http';
    if (cfg.tls.cert && cfg.tls.key) {
        const cert = readFileSync(fromRepo(cfg.tls.cert));
        const key = readFileSync(fromRepo(cfg.tls.key));
        server = createHttpsServer({ cert, key, minVersion: 'TLSv1.2' }, onRequest);
        scheme = 'https';
        // Electron's certificate.fingerprint format: sha256 of the DER cert.
        const der = new X509Certificate(cert).raw;
        const fp = `sha256/${createHash('sha256').update(der).digest('base64')}`;
        console.log(`[web] TLS certificate fingerprint (desktop.yaml ui.cert_fingerprint): ${fp}`);
    } else {
        server = createHttpServer(onRequest);
        console.warn('[web] serving plain HTTP. Desktops must set ui.allow_insecure_http: true; prefer tls in configs/web.yaml.');
    }

    server.listen(cfg.port, cfg.host, () => {
        console.log(`[web] UI v${version} from ${root}`);
        console.log(`[web] listening on ${scheme}://${cfg.host}:${cfg.port}/`);
        if (cfg.allow.length) console.log(`[web] allowed clients: ${cfg.allow.join(', ')}`);
    });

    const stop = () => server.close(() => process.exit(0));
    process.on('SIGTERM', stop);
    process.on('SIGINT', stop);
}

main();
