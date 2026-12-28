/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BASE_PATH?: string;
  readonly VITE_ROUTING_MODE?: 'history' | 'hash';
  readonly VITE_SW_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
