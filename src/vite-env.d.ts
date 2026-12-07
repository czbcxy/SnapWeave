/// <reference types="vite/client" />

import type { SnapweaveApi } from '../electron/preload';

declare global {
  interface Window {
    snapweave: SnapweaveApi;
  }
}
export {};
