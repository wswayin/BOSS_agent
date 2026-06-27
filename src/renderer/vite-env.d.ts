/// <reference types="vite/client" />

import type { BossDesktopApi } from "../../electron/preload";

declare global {
  interface Window {
    bossDesktop?: BossDesktopApi;
  }
}
