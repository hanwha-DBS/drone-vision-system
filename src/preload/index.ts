import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
    EVENT_CHANNELS,
    INVOKE_CHANNELS,
    type DroneApi,
    type EventChannel,
    type InvokeChannel,
} from '../shared/ipc';

// The renderer runs isolated (no Node, no require). This bridge is its only
// way to reach the main process, and only through the channels whitelisted
// in src/shared/ipc.ts.

const invokeAllowed = new Set<string>(INVOKE_CHANNELS);
const eventAllowed = new Set<string>(EVENT_CHANNELS);

const api: DroneApi = {
    invoke(channel: InvokeChannel, ...args: unknown[]) {
        if (!invokeAllowed.has(channel)) {
            return Promise.reject(new Error(`IPC channel not allowed: ${channel}`));
        }
        return ipcRenderer.invoke(channel, ...args);
    },
    on(channel: EventChannel, listener: (payload: unknown) => void) {
        if (!eventAllowed.has(channel)) {
            throw new Error(`IPC event not allowed: ${channel}`);
        }
        const wrapped = (_event: IpcRendererEvent, payload: unknown) => listener(payload);
        ipcRenderer.on(channel, wrapped);
        return () => {
            ipcRenderer.removeListener(channel, wrapped);
        };
    },
} as DroneApi;

contextBridge.exposeInMainWorld('api', api);
