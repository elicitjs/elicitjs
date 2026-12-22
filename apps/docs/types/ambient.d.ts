declare module '*.css';

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly PROD: boolean;
  readonly MODE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// `@elicit` is typed by tsconfig paths → ./elicit.d.ts, the library's declared
// public API. Do not re-declare the module here as `any`: that kills IntelliSense for
// Elicit / plot / edit.
