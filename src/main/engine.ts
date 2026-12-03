import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as zmq from 'zeromq';
import { APP_ROOT, sendToRenderer } from './window';

export const ENGINE_PORT = 5555;

let pythonProcess: ChildProcess | null = null;
let engineReady = false;
// Last error-ish line seen on the engine's stdout/stderr, surfaced in the
// engine-crashed event so the UI can show *why* it died (e.g. port in use).
let lastEngineError = '';

export function isEngineReady(): boolean {
    return engineReady;
}

/** Send one JSON request to the engine's ZMQ REP socket and await the reply. */
export async function sendZmqRequest<T = Record<string, unknown>>(
    payload: Record<string, unknown>,
    timeoutMs = 120000
): Promise<T> {
    const sock = new zmq.Request();
    let timer: NodeJS.Timeout | undefined;

    try {
        sock.connect(`tcp://127.0.0.1:${ENGINE_PORT}`);
        await sock.send(JSON.stringify(payload));

        const timeoutPromise = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('TIMEOUT')), timeoutMs);
        });
        const [result] = await Promise.race([sock.receive(), timeoutPromise]);
        return JSON.parse(result.toString()) as T;
    } finally {
        clearTimeout(timer);
        sock.close();
    }
}

function resolvePythonPath(): string {
    // Prefer the project venv (pinned ultralytics/transformers versions);
    // fall back to whatever `python` is on PATH.
    const venvPython = join(APP_ROOT, '.venv', 'Scripts', 'python.exe');
    return existsSync(venvPython) ? venvPython : 'python';
}

/**
 * Best-effort cleanup of an orphaned engine. If a previous engine process
 * didn't exit cleanly (app force-closed / crashed), it keeps port 5555 bound
 * and the fresh engine crashes at bind() with "Address in use" — before it can
 * print READY — which the UI shows as an engine error. Find the process owning
 * the port and, if it's a python, kill it so the new engine can bind. Never
 * rejects — the spawn proceeds either way, and engine.py reports a clear
 * message if the port is still held.
 */
function freeEnginePort(): Promise<void> {
    return new Promise((resolve) => {
        if (process.platform === 'win32') {
            const ps = [
                `$conns = Get-NetTCPConnection -LocalPort ${ENGINE_PORT} -State Listen -ErrorAction SilentlyContinue;`,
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
            // mac/linux: lsof gives the listener pid; kill it best-effort.
            execFile(
                '/bin/sh',
                ['-c', `lsof -ti tcp:${ENGINE_PORT} -sTCP:LISTEN | xargs -r kill -9`],
                () => setTimeout(resolve, 200)
            );
        }
    });
}

/**
 * ENGINE_EXTERNAL=1: the engine is already running elsewhere (e.g. a podman
 * container publishing :5555 — see podman.mk). Don't spawn one, and don't run
 * freeEnginePort(), which would kill the container's port forwarder.
 */
async function waitForExternalEngine(): Promise<void> {
    console.log(`[Main] ENGINE_EXTERNAL=1 — waiting for engine on :${ENGINE_PORT}`);
    for (;;) {
        try {
            const reply = await sendZmqRequest<{ status?: string }>({ type: 'ping' }, 2000);
            if (reply && reply.status === 'pong') break;
        } catch {
            // not up yet
        }
        await new Promise((r) => setTimeout(r, 1000));
    }
    engineReady = true;
    console.log('[Main] external engine is ready');
    sendToRenderer('engine-ready');
}

export async function startPythonEngine(): Promise<void> {
    if (process.env.ENGINE_EXTERNAL === '1') {
        return waitForExternalEngine();
    }

    // Clear any orphaned engine holding the port before spawning a fresh one.
    await freeEnginePort();

    return new Promise((resolve) => {
        const pythonPath = resolvePythonPath();
        console.log('[Main] starting python engine:', pythonPath);
        lastEngineError = '';

        const proc = spawn(pythonPath, ['engine.py'], {
            cwd: APP_ROOT,
            env: {
                ...process.env,
                PYTHONUNBUFFERED: '1',
            },
        });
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

                if (log.includes('READY')) {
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

        proc.on('close', (code) => {
            engineReady = false;
            sendToRenderer('engine-crashed', { code, detail: lastEngineError });
        });
    });
}

export function stopPythonEngine(): void {
    if (pythonProcess) {
        console.log('[Main] stopping python engine');
        pythonProcess.kill();
    }
}
