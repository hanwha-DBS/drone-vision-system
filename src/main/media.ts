import { createReadStream, promises as fs } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { engineRequest } from './engine';

// media:// — how the renderer shows videos and images without file:// URLs.
// A page served from the web server (https://…) is not allowed to load
// file://, and shouldn't be able to read arbitrary local files anyway.
//
//   media://local/<base64url(path)>   a file on this PC — only ones the user
//                                     picked or that sit in the watch folder
//   media://engine/<base64url(path)>  a file on the engine PC (event images),
//                                     fetched over ZeroMQ; the engine itself
//                                     limits which folders it will serve
//
// Both honor HTTP Range requests so <video> can seek.

const SCHEME = 'media';
const ENGINE_CHUNK = 4 * 1024 * 1024;

const MIME: Record<string, string> = {
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
    '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.bmp': 'image/bmp',
    '.webp': 'image/webp', '.gif': 'image/gif',
};

const grantedFiles = new Set<string>();
const grantedFolders = new Set<string>();

const norm = (p: string) => {
    const r = resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
};

/** Allow the renderer to load this local file through media://local/. */
export function grantLocalFile(path: string): void {
    grantedFiles.add(norm(path));
}

/** Allow files directly inside this folder (the watch folder). */
export function grantLocalFolder(folder: string): void {
    grantedFolders.add(norm(folder));
}

function isGranted(path: string): boolean {
    const p = norm(path);
    if (grantedFiles.has(p)) return true;
    for (const folder of grantedFolders) {
        if (p.startsWith(folder + sep) && !p.slice(folder.length + 1).includes(sep)) return true;
    }
    return false;
}

/** Must run before app 'ready'. */
export function registerMediaScheme(): void {
    protocol.registerSchemesAsPrivileged([
        {
            scheme: SCHEME,
            privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
        },
    ]);
}

function decodeTarget(url: URL): string {
    const b64 = url.pathname.replace(/^\/+/, '').replace(/-/g, '+').replace(/_/g, '/');
    return Buffer.from(b64, 'base64').toString('utf8');
}

/** "bytes=START-END" → clamped [start, end] (inclusive), or null for none/invalid. */
function parseRange(header: string | null, size: number): [number, number] | null | 'invalid' {
    if (!header) return null;
    const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
    if (!m || (!m[1] && !m[2])) return 'invalid';
    let start: number;
    let end: number;
    if (!m[1]) {
        // suffix range: last N bytes
        start = Math.max(0, size - Number(m[2]));
        end = size - 1;
    } else {
        start = Number(m[1]);
        end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    }
    if (start > end || start >= size) return 'invalid';
    return [start, end];
}

function respond(
    body: ReadableStream<Uint8Array> | null,
    path: string,
    size: number,
    range: [number, number] | null
): Response {
    const headers = new Headers({
        'Content-Type': MIME[extname(path).toLowerCase()] ?? 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
    });
    if (range) {
        headers.set('Content-Range', `bytes ${range[0]}-${range[1]}/${size}`);
        headers.set('Content-Length', String(range[1] - range[0] + 1));
        return new Response(body, { status: 206, headers });
    }
    headers.set('Content-Length', String(size));
    return new Response(body, { status: 200, headers });
}

const fail = (status: number, msg: string) => new Response(msg, { status });

async function serveLocal(path: string, request: Request): Promise<Response> {
    if (!isGranted(path)) return fail(403, 'not a file the user selected');
    let size: number;
    try {
        const st = await fs.stat(path);
        if (!st.isFile()) return fail(404, 'not a file');
        size = st.size;
    } catch {
        return fail(404, 'not found');
    }
    const range = parseRange(request.headers.get('Range'), size);
    if (range === 'invalid') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const [start, end] = range ?? [0, Math.max(0, size - 1)];
    const stream = size === 0 ? null : (Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream<Uint8Array>);
    return respond(stream, path, size, range);
}

interface ReadFileReply {
    status: string;
    msg?: string;
    size?: number;
}

async function readEngineChunk(path: string, offset: number, length: number) {
    const { reply, attachments } = await engineRequest<ReadFileReply>(
        { type: 'read_file', path, offset, length },
        { timeoutMs: 30000 }
    );
    if (reply.status !== 'ok') {
        const err = new Error(reply.msg || 'read failed') as Error & { notFound?: boolean };
        err.notFound = /not found|not allowed/i.test(reply.msg || '');
        throw err;
    }
    return { size: Number(reply.size) || 0, data: attachments[0] ?? Buffer.alloc(0) };
}

async function serveEngine(path: string, request: Request): Promise<Response> {
    // The first chunk also tells us the file size.
    const rangeHeader = request.headers.get('Range');
    const explicitStart = /^bytes=(\d+)-/.exec(rangeHeader ?? '');
    let first;
    try {
        first = await readEngineChunk(path, explicitStart ? Number(explicitStart[1]) : 0, ENGINE_CHUNK);
    } catch (err) {
        return fail((err as { notFound?: boolean }).notFound ? 404 : 502, (err as Error).message);
    }
    const size = first.size;
    const range = parseRange(rangeHeader, size);
    if (range === 'invalid') return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    const [start, end] = range ?? [0, Math.max(0, size - 1)];

    // Suffix ranges ("bytes=-N") start somewhere other than where we read.
    let pending: Buffer | null = start === (explicitStart ? Number(explicitStart[1]) : 0) ? first.data : null;
    let offset = start;
    const stream = size === 0 ? null : new ReadableStream<Uint8Array>({
        async pull(controller) {
            try {
                if (offset > end) {
                    controller.close();
                    return;
                }
                const chunk = pending ?? (await readEngineChunk(path, offset, ENGINE_CHUNK)).data;
                pending = null;
                if (chunk.length === 0) {
                    controller.close();
                    return;
                }
                const slice = chunk.subarray(0, Math.min(chunk.length, end - offset + 1));
                offset += slice.length;
                controller.enqueue(new Uint8Array(slice));
            } catch (err) {
                controller.error(err);
            }
        },
    });
    return respond(stream, path, size, range);
}

export function installMediaProtocol(): void {
    protocol.handle(SCHEME, async (request) => {
        let url: URL;
        let path: string;
        try {
            url = new URL(request.url);
            path = decodeTarget(url);
        } catch {
            return fail(400, 'bad media url');
        }
        if (!path) return fail(400, 'empty path');
        if (url.hostname === 'local') return serveLocal(path, request);
        if (url.hostname === 'engine') return serveEngine(path, request);
        return fail(404, 'unknown media host');
    });
}
