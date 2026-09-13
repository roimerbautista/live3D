import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Las variables VITE_* viven en el .env de la raíz del monorepo, no en packages/client.
// Sin esto, import.meta.env.VITE_SERVER_URL queda siempre undefined y el cliente cae
// al fallback de localhost, incluso en producción.
const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export default defineConfig({
  envDir: repoRoot,
  server: {
    port: 5173,
    host: true,
  },
});
