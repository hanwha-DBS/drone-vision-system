import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as zmq from 'zeromq';
import { isLoopbackHost, type DesktopConfig } from '../shared/config';
import { getConfig, onConfigChange } from './config';
import { APP_ROOT, BUNDLED_ENGINE_DIR } from './paths';
import { sendToRenderer } from './window';

// Client side of the engine's ZeroMQ REQ/REP protocol. The engine may run on
// this PC (spawned here, or in a container) or on another PC — host, port,
// auth token and CurveZMQ key all come from configs/desktop.yaml.

let pythonProcess: ChildProcess | null = null;
let engineReady = false;
// Bumped on every (re)start so stale wait loops and exit handlers stand down.
let generation = 0;
// Last error-ish line seen on the engine's stdout/stderr, surfaced in the
// engine-crashed event so the UI can show *why* it died (e.g. port in use).
let lastEngineError = '';

export function isEngineReady(): boolean {
    return engineReady;
}

/** True when the engine runs on another machine (files must be uploaded). */
export function isEngineRemote(cfg: DesktopConfig = getConfig()): boolean {
    return !isLoopbackHost(cfg.engine.host);
}

function shouldSpawn(cfg: DesktopConfig): boolean {
    return cfg.engine.spawn === 'always' || (cfg.engine.spawn === 'auto' && !isEngineRemote(cfg));
}

function endpoint(cfg: DesktopConfig): string {
    const host = cfg.engine.host.includes(':') && !cfg.engine.host.startsWith('[')
        ? `[${cfg.engine.host}]` // bare IPv6
        : cfg.engine.host;
    return `tcp://${host}:${cfg.engine.port}`;
}

// One client keypair per process; the engine only needs our public half
// during the handshake, so it doesn't matter that it changes per launch.
let clientKeys: { publicKey: string; secretKey: string } | null = null;

export interface EngineTarget {
    host: string;
    port: number;
    auth_token: string;
    server_public_key: string;
}

export interface RawReply<T> {
    reply: T;
    /** Binary frames after the JSON reply (read_file). */
    attachments: Buffer[];
}

/**
 * Send one JSON request (plus optional binary frames) and await the reply.
 * A fresh REQ socket per request: REQ is strictly send/receive lockstep, and
 * a socket left waiting on a timed-out reply is unusable.
 */
export async function engineRequest<T = Record<string, unknown>>(
    payload: Record<string, unknown>,
    opts: { timeoutMs?: number; attachments?: Buffer[]; target?: EngineTarget } = {}
): Promise<RawReply<T>> {
    const cfg = getConfig();
    const target: EngineTarget = opts.target ?? cfg.engine;
    const sock = new zmq.Request({ linger: 0 });
    let timer: NodeJS.Timeout | undefined;

    try {
        if (target.server_public_key) {
            clientKeys ??= zmq.curveKeyPair();
            sock.curveServerKey = target.server_public_key;
            sock.curvePublicKey = clientKeys.publicKey;
            sock.curveSecretKey = clientKeys.secretKey;
        }
        sock.connect(endpoint({ ...cfg, engine: { ...cfg.engine, ...target } }));

        const body = target.auth_token ? { ...payload, auth: target.auth_token } : payload;
        const frames: (string | Buffer)[] = [JSON.stringify(body), ...(opts.attachments ?? [])];
        await sock.send(frames);

        const timeoutPromise = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('TIMEOUT')), opts.timeoutMs ?? 120000);
        });
        const [head, ...rest] = await Promise.race([sock.receive(), timeoutPromise]);
        return { reply: JSON.parse(head.toString()) as T, attachments: rest };
    } finally {
        clearTimeout(timer);
        sock.close();
    }
}

/** Send one JSON request to the engine's ZMQ REP socket and await the reply. */
export async function sendZmqRequest<T = Record<string, unknown>>(
    payload: Record<string, unknown>,
    timeoutMs = 120000
): Promise<T> {
    return (await engineRequest<T>(payload, { timeoutMs })).reply;
}

/** Ping an engine with explicit settings (Settings → Test connection). */
export async function testEngineConnection(
    target: EngineTarget
): Promise<{ status: 'ok' | 'error'; msg?: string; ms?: number }> {
    const started = Date.now();
    try {
        const { reply } = await engineRequest<{ status?: string; msg?: string }>(
            { type: 'ping' },
            { timeoutMs: 4000, target }
        );
        if (reply.status === 'pong') return { status: 'ok', ms: Date.now() - started };
        return { status: 'error', msg: reply.msg || 'unexpected reply' };
    } catch (err) {
        const msg = (err as Error).message;
        return {
            status: 'error',
            msg: msg === 'TIMEOUT'
                ? 'no reply (engine down, firewall, or CurveZMQ key mismatch)'
                : msg,
        };
    }
}

function resolvePythonPath(): string {
    // Prefer the project venv (pinned ultralytics/transformers versions);
    // fall back to whatever python is on PATH.
    const candidates = process.platform === 'win32'
        ? [join(APP_ROOT, '.venv', 'Scripts', 'python.exe')]
        : [join(APP_ROOT, '.venv', 'bin', 'python')];
    const found = candidates.find((p) => existsSync(p));
    return found ?? (process.platform === 'win32' ? 'python' : 'python3');
}

/**
 * How to launch a local engine: $ENGINE_BIN, else the packaged engine bundled
 * under resources/engine (make dist-desktop-<os> BUNDLE_ENGINE=1), else
 * `python engine.py` from the project root (development).
 */
function resolveEngineCommand(): { cmd: string; args: string[]; cwd: string } {
    const exe = process.platform === 'win32' ? 'drone-engine.exe' : 'drone-engine';
    const bin = process.env.ENGINE_BIN || join(BUNDLED_ENGINE_DIR, exe);
    if (existsSync(bin)) return { cmd: bin, args: [], cwd: dirname(bin) };
    return { cmd: resolvePythonPath(), args: ['engine.py'], cwd: APP_ROOT };
}

/**
 * Best-effort cleanup of an orphaned engine. If a previous engine process
 * didn't exit cleanly (app force-closed / crashed), it keeps the port bound
 * and the fresh engine crashes at bind() with "Address in use" — before it can
 * print READY — which the UI shows as an engine error. Find the process owning
 * the port and, if it's a python, kill it so the new engine can bind. Never
 * rejects — the spawn proceeds either way, and engine.py reports a clear
 * message if the port is still held.
 */
function freeEnginePort(port: number): Promise<void> {
    return new Promise((resolve) => {
        if (process.platform === 'win32') {
            const ps = [
                `$conns = Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue;`,
                `foreach ($procId in ($conns.OwningProcess | Select-Object -Unique)) {`,
                `  $p = Get-Process -Id $procId -ErrorAction SilentlyContinue;`,
                `  if ($p -and $p.ProcessName -like 'python*') {`,
                `    Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue;`,
                `    Write-Output "freed engine port from python PID $procId";`,
                `  }`,
                `}`,
            ].join(' ');
            execFile(
                'powershell.exe',
                ['-NoProfile', '-NonInteractive', '-Command', ps],
                (_err, stdout) => {
                    if (stdout && stdout.trim()) console.log('[Main]', stdout.trim());
                    // Give Windows a moment to release the port after the kill.
                    setTimeout(resolve, 400);
                }
            );
        } else {
            // mac/linux: kill only python listeners — not e.g. a container's
            // port forwarder that happens to publish the same port.
            execFile(
                '/bin/sh',
                ['-c', `for p in $(lsof -ti tcp:${port} -sTCP:LISTEN); do ps -p $p -o comm= | grep -qi python && kill -9 $p; done; true`],
                () => setTimeout(resolve, 200)
            );
        }
    });
}

/**
 * The engine is already running elsewhere (another PC, or a podman container
 * publishing the port — see podman.mk). Poll until it answers; never spawn,
 * and never run freeEnginePort(), which could kill a port forwarder.
 */
async function waitForExternalEngine(gen: number): Promise<void> {
    const cfg = getConfig();
    console.log(`[Main] waiting for external engine at ${endpoint(cfg)}`);
    while (gen === generation) {
        try {
            const reply = await sendZmqRequest<{ status?: string; msg?: string }>({ type: 'ping' }, 2000);
            if (reply.status === 'pong') break;
            if (reply.msg) lastEngineError = reply.msg; // e.g. unauthorized
        } catch {
            // not up yet
        }
        await new Promise((r) => setTimeout(r, 1000));
    }
    if (gen !== generation) return;
    engineReady = true;
    console.log('[Main] external engine is ready');
    sendToRenderer('engine-ready');
}

async function spawnLocalEngine(gen: number): Promise<void> {
    const cfg = getConfig();
    // Clear any orphaned engine holding the port before spawning a fresh one.
    await freeEnginePort(cfg.engine.port);
    if (gen !== generation) return;

    return new Promise((resolve) => {
        const { cmd: pythonPath, args, cwd } = resolveEngineCommand();
        console.log('[Main] starting engine:', pythonPath, ...args);
        lastEngineError = '';

        const env: NodeJS.ProcessEnv = {
            ...process.env,
            PYTHONUNBUFFERED: '1',
            ENGINE_PORT: String(cfg.engine.port),
            ENGINE_AUTH_TOKEN: cfg.engine.auth_token,
        };
        // No server key configured here → make sure engine.yaml can't turn
        // encryption on for an engine we're about to talk to in plaintext.
        if (!cfg.engine.server_public_key) env.ENGINE_CURVE_SECRET_KEY = 'off';

        const proc = spawn(pythonPath, args, { cwd, env });
        pythonProcess = proc;

        proc.stdout.on('data', (data: Buffer) => {
            for (const line of data.toString().split('\n')) {
                const log = line.trim();
                if (!log) continue;

                console.log('[Python]', log);

                // engine.py prints fatal startup problems (e.g. port bind
                // failure) to stdout with this prefix — remember the last one.
                if (log.includes('[AI Engine ERR]')) {
                    lastEngineError = log;
                }

                if (log.includes('READY') && gen === generation) {
                    engineReady = true;
                    sendToRenderer('engine-ready');
                    resolve();
                }
            }
        });

        proc.stderr.on('data', (data: Buffer) => {
            const text = data.toString();
            const lastLine = text.trim().split('\n').pop();
            if (lastLine) lastEngineError = lastLine;
            console.error('[Python ERR]', text);
        });

        proc.on('error', (err) => {
            lastEngineError = `failed to start ${pythonPath}: ${err.message}`;
        });

        proc.on('close', (code) => {
            if (pythonProcess === proc) pythonProcess = null;
            if (gen !== generation) return; // stopped on purpose (reconfigure/quit)
            engineReady = false;
            sendToRenderer('engine-crashed', { code, detail: lastEngineError });
            resolve();
        });
    });
}

export async function startPythonEngine(): Promise<void> {
    const gen = ++generation;
    engineReady = false;
    const cfg = getConfig();
    if (shouldSpawn(cfg)) return spawnLocalEngine(gen);
    return waitForExternalEngine(gen);
}

export function stopPythonEngine(): void {
    generation++;
    engineReady = false;
    if (pythonProcess) {
        console.log('[Main] stopping python engine');
        pythonProcess.kill();
        pythonProcess = null;
    }
}

// Reconnect when Settings changes anything about how the engine is reached.
onConfigChange((next, prev) => {
    const a = next.engine;
    const b = prev.engine;
    const changed = a.host !== b.host || a.port !== b.port || a.spawn !== b.spawn
        || a.auth_token !== b.auth_token || a.server_public_key !== b.server_public_key;
    if (!changed) return;
    console.log('[Main] engine connection settings changed — reconnecting');
    stopPythonEngine();
    sendToRenderer('engine-reconnecting');
    void startPythonEngine();
});
