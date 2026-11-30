// Builds the `show` card into one self-contained file, assets/view.html.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
    root: here,
    plugins: [viteSingleFile()],
    logLevel: 'warn',
    build: {
        outDir: path.join(here, '..', 'assets'),
        emptyOutDir: false,
        target: 'es2022',
        rollupOptions: { input: path.join(here, 'view.html') },
    },
});
