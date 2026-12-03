import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, resolve } from 'node:path';
import { mapPathToEngine } from '../shared/config';
import { getConfig } from './config';
import { engineRequest, isEngineRemote } from './engine';
import { sendToRenderer } from './window';

// Getting a file picked on this PC to the engine. Three cases:
//   - stream URL (rtsp://…)          → sent as-is, the engine opens it
//   - path covered by media.path_map → rewritten to the engine's mount point
//   - engine on another PC           → uploaded in chunks; the engine replies
//                                      with where it stored the copy
// An upload is keyed by (path, size, mtime), so re-running the same file
// reuses the copy already on the engine instead of sending it again.

const STREAM_RE = /^(rtsp|rtsps|rtmp|rtmps|http|https|udp|tcp|srt|mms|mmsh):\/\//i;

interface UploadBeginReply {
    status: string;
    msg?: string;
    upload_id?: string;
    path?: string;
    complete?: boolean;
}

export async function resolveEnginePath(localPath: string): Promise<string> {
    if (STREAM_RE.test(localPath)) return localPath;

    const cfg = getConfig();
    const mapped = mapPathToEngine(localPath, cfg.media.path_map);
    if (cfg.media.upload === 'never') return mapped ?? localPath;
    if (cfg.media.upload === 'auto') {
        if (mapped) return mapped;
        if (!isEngineRemote(cfg)) return localPath;
    }
    return uploadFile(localPath);
}

async function uploadFile(localPath: string): Promise<string> {
    const full = resolve(localPath);
    const stat = await fs.stat(full);
    const name = basename(full);
    const key = createHash('sha256')
        .update(`${full}|${stat.size}|${stat.mtimeMs}`)
        .digest('hex')
        .slice(0, 32);

    const begin = (
        await engineRequest<UploadBeginReply>(
            { type: 'upload_begin', name, size: stat.size, key },
            { timeoutMs: 15000 }
        )
    ).reply;
    if (begin.status !== 'ok') throw new Error(begin.msg || 'upload refused by engine');
    if (begin.complete && begin.path) {
        console.log(`[Transfer] ${name}: already on engine`);
        return begin.path;
    }

    const chunkSize = getConfig().media.upload_chunk_mb * 1024 * 1024;
    const handle = await fs.open(full, 'r');
    const buffer = Buffer.allocUnsafe(chunkSize);
    let offset = 0;
    let lastProgress = 0;
    try {
        while (offset < stat.size) {
            const { bytesRead } = await handle.read(buffer, 0, chunkSize, offset);
            if (bytesRead === 0) throw new Error('file shrank while uploading');
            const { reply } = await engineRequest<{ status: string; msg?: string }>(
                { type: 'upload_chunk', upload_id: begin.upload_id, offset },
                { timeoutMs: 60000, attachments: [Buffer.from(buffer.subarray(0, bytesRead))] }
            );
            if (reply.status !== 'ok') throw new Error(reply.msg || 'chunk rejected');
            offset += bytesRead;

            const now = Date.now();
            if (now - lastProgress > 250 || offset >= stat.size) {
                lastProgress = now;
                sendToRenderer('upload-progress', { name, sent: offset, total: stat.size });
            }
        }
    } finally {
        await handle.close();
    }

    const end = (
        await engineRequest<{ status: string; msg?: string; path?: string }>(
            { type: 'upload_end', upload_id: begin.upload_id },
            { timeoutMs: 30000 }
        )
    ).reply;
    if (end.status !== 'ok' || !end.path) throw new Error(end.msg || 'upload not finalized');
    console.log(`[Transfer] ${name}: uploaded ${stat.size} bytes → ${end.path}`);
    return end.path;
}
