/// <reference types="vite/client" />
import type { DroneApi } from '../../shared/ipc';

declare global {
    interface Window {
        /** Exposed by src/preload/index.ts. */
        api: DroneApi;
    }
}
