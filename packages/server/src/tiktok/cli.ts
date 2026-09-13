/**
 * `npm run tiktok:test -- @usuario`
 *
 * Conecta al live y escupe los eventos normalizados por consola. Sin argumento usa
 * lo que diga `TIKTOK_SOURCE` en el `.env` (por defecto, el simulador).
 *
 *   npm run tiktok:test                 → simulador
 *   npm run tiktok:test -- @miusuario   → live real
 *   npm run tiktok:test -- --raw        → además vuelca el objeto crudo
 */
import { createLiveEventSource, describeEvent, describeStatus } from "./index.js";

const args = process.argv.slice(2);
const raw = args.includes("--raw");
const username = args.find((arg) => !arg.startsWith("--"));

const source = createLiveEventSource(username);
const counts = new Map<string, number>();

source.onStatus((status) => console.log(`[${source.kind}] ${describeStatus(status)}`));

source.onEvent((event) => {
  counts.set(event.type, (counts.get(event.type) ?? 0) + 1);
  console.log(describeEvent(event));
  if (raw) console.dir(event, { depth: 4 });
});

// Resumen cada 10 s, para ver de un vistazo si el flujo sigue vivo.
const summary = setInterval(() => {
  if (counts.size === 0) return;
  const line = [...counts].map(([type, n]) => `${type}:${n}`).join("  ");
  console.log(`── acumulado ── ${line}`);
}, 10_000);

async function shutdown() {
  clearInterval(summary);
  await source.stop();
  console.log("\nchau.");
  process.exit(0);
}

process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

await source.start();
