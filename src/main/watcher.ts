import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { FolderWatchReply } from '../shared/ipc';
import { sendToRenderer } from './window';

// Polls a folder for new video files and reports each one once its size has
// stopped changing for WATCH_STABILITY_MS (i.e. the copy/recording finished).

const VIDEO_EXTS = /\.(mp4|avi|mov|mkv|webm)$/i;
const WATCH_STABILITY_MS = 2000;
const WATCH_POLL_MS = 1500;

let watchInterval: NodeJS.Timeout | null = null;
let watchFolder: string | null = null;
const watchSeenFiles = new Set<string>();
const watchStability = new Map<string, { size: number; since: number }>();

async function pollWatchFolder(): Promise<void> {
    if (!watchFolder) return;
    try {
        const entries = await fs.readdir(watchFolder, { withFileTypes: true });
        const now = Date.now();

        for (const entry of entries) {
            if (!entry.isFile() || !VIDEO_EXTS.test(entry.name)) continue;
            const full = join(watchFolder, entry.name);
            if (watchSeenFiles.has(full)) continue;

            let stat;
            try {
                stat = await fs.stat(full);
            } catch {
                continue;
            }

            const prev = watchStability.get(full);
            if (!prev || prev.size !== stat.size) {
                watchStability.set(full, { size: stat.size, since: now });
                continue;
            }

            if (now - prev.since >= WATCH_STABILITY_MS) {
                watchSeenFiles.add(full);
                watchStability.delete(full);
                sendToRenderer('watched-file-ready', {
                    path: full,
                    size: stat.size,
                    timestamp: new Date().toISOString(),
                });
            }
        }
    } catch (err) {
        console.error('[Watcher] poll error:', (err as Error).message);
    }
}

function clearTimer(): void {
    if (watchInterval) {
        clearInterval(watchInterval);
        watchInterval = null;
    }
}

export async function startFolderWatch(folderPath: string): Promise<FolderWatchReply> {
    if (!folderPath) return { status: 'error', msg: 'folder path required' };

    clearTimer();
    watchSeenFiles.clear();
    watchStability.clear();
    watchFolder = folderPath;

    try {
        // Don't baseline existing files — they may be unprocessed.
        // The renderer's processedSet (localStorage) handles dedup across sessions.
        const entries = await fs.readdir(folderPath, { withFileTypes: true });
        const existingCount = entries.filter((e) => e.isFile() && VIDEO_EXTS.test(e.name)).length;
        watchInterval = setInterval(pollWatchFolder, WATCH_POLL_MS);
        void pollWatchFolder();
        return { status: 'ok', folder: folderPath, existing_count: existingCount };
    } catch (err) {
        watchFolder = null;
        return { status: 'error', msg: (err as Error).message };
    }
}

export function stopFolderWatch(): void {
    clearTimer();
    watchFolder = null;
    watchSeenFiles.clear();
    watchStability.clear();
}

/** Stop polling only (app shutdown). */
export function disposeFolderWatch(): void {
    clearTimer();
}
