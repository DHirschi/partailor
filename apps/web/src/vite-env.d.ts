/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SOURCE_URL?: string;
  readonly VITE_SUPPORT_URL?: string;
  /** "browser": keep the library in IndexedDB instead of on the server. */
  readonly VITE_LIBRARY?: "server" | "browser";
  /** "true": the browser-only build without a server (see src/mode.ts). */
  readonly VITE_STATIC?: string;
  /** Operator details for the legal notice and privacy policy of the browser-only build (see components/Legal.tsx). */
  readonly VITE_LEGAL_NAME?: string;
  readonly VITE_LEGAL_ADDRESS?: string;
  readonly VITE_LEGAL_EMAIL?: string;
  readonly VITE_LEGAL_HOST?: string;
  /** Cloudflare Web Analytics site token for the public Partailor Online; analytics is off without it. */
  readonly VITE_CF_ANALYTICS_TOKEN?: string;
}
declare module "*.scad?raw" {
  const content: string;
  export default content;
}

/** Set by vite.config.ts at build time. */
declare const __APP_BUILD__: { commit: string; built: string };
/** Partailor Online's address (ONLINE_URL), where Partailor Server's share links point; empty until it is published. */
declare const __SHARE_BASE__: string;
