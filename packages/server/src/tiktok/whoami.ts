/**
 * `npm run tiktok:whoami -- @tuusuario [--room @otrousuario]`
 *
 * Averigua tu `userId` de TikTok, que es lo que va en `HOST_TIKTOK_USER_ID` para que
 * el juego reconozca tus comentarios como comandos de host.
 *
 * Son dos cosas distintas y conviene no confundirlas:
 *   - **a qué live se conecta** (`--room`, o `TIKTOK_USERNAME` del .env)
 *   - **de quién queremos el id** (el argumento suelto)
 *
 * Normalmente coinciden, porque transmitís vos. Pero si estás probando contra el live
 * de otra persona, el id que necesitás sigue siendo el tuyo: conectás a la sala de esa
 * persona y comentás desde tu cuenta.
 *
 * ## Por qué no se saca de la info de la sala
 *
 * `roomInfo.owner.id` parece la respuesta obvia, pero llega como **number** de
 * JavaScript y los userId de TikTok tienen 19 dígitos: no entran en un entero seguro
 * y llegan redondeados. El valor se ve perfectamente válido y es incorrecto —
 * comparado contra el `user.id` real nunca coincide, así que el host jamás sería
 * reconocido y no habría ningún error que lo explique.
 *
 * El camino confiable es el protobuf de los eventos, donde `user.id` es un string
 * exacto. Por eso esto espera a que escribas algo en tu propio live.
 */
import { TikTokLiveConnection, WebcastEvent } from "tiktok-live-connector";

const args = process.argv.slice(2);
const clean = (v: string | undefined) => (v ?? "").replace(/^@/, "").trim();

const roomFlagIndex = args.indexOf("--room");
const roomArg = roomFlagIndex !== -1 ? args[roomFlagIndex + 1] : undefined;
// Mismo cuidado que en say.ts: con roomFlagIndex en -1, `-1 + 1 = 0` descartaría
// el primer argumento. Acá venía funcionando de casualidad porque caía al
// TIKTOK_USERNAME del .env.
const positional = args.find(
  (a, i) => !a.startsWith("--") && !(roomFlagIndex !== -1 && i === roomFlagIndex + 1)
);

/** De quién queremos el userId. */
const target = clean(positional) || clean(process.env.TIKTOK_USERNAME);
/** A qué live nos conectamos para escucharlo. */
const room = clean(roomArg) || clean(process.env.TIKTOK_USERNAME) || target;

if (!target || !room) {
  console.error("Uso: npm run tiktok:whoami -- @tuusuario [--room @otrousuario]");
  process.exit(1);
}

type WebcastEmitter = { on(event: string, handler: (data: any) => void): unknown };

const connection = new TikTokLiveConnection(room, {
  processInitialData: true,
  fetchRoomInfoOnConnect: true,
  enableExtendedGiftInfo: false,
});

const emitter = connection as unknown as WebcastEmitter;
emitter.on("error", () => {});

console.log(`\nConectando al live de @${room}…`);

console.log(`Buscando el userId de @${target}`);

let resuelto = false;

function revisar(user: any): void {
  if (resuelto || !user) return;
  if (String(user.displayId ?? "").toLowerCase() !== target.toLowerCase()) return;

  resuelto = true;
  console.log(`\n✅ Encontrado: @${user.displayId}  (${user.nickname})\n`);
  console.log("Pegá esta línea en tu .env:\n");
  console.log(`HOST_TIKTOK_USER_ID=${user.id}\n`);
  connection.disconnect();
  process.exit(0);
}

for (const evento of [WebcastEvent.CHAT, WebcastEvent.SOCIAL, WebcastEvent.MEMBER, WebcastEvent.LIKE]) {
  emitter.on(evento, (data: any) => revisar(data?.user));
}

try {
  await connection.connect();
} catch (err: any) {
  console.error(`\n❌ No se pudo conectar: ${err?.info ?? err?.message ?? err}`);
  console.error("   ¿Está el live activo?\n");
  process.exit(1);
}

console.log("Conectado.\n");
console.log("👉 Escribí cualquier cosa en el chat de tu propio live (desde tu celular).");
console.log("   Con eso alcanza para leer tu userId exacto.\n");

setTimeout(() => {
  if (resuelto) return;
  console.error("\n⏳ Pasaron 2 minutos sin ver ningún comentario tuyo.");
  console.error("   Escribí algo en el chat de tu live y volvé a intentar.\n");
  connection.disconnect();
  process.exit(1);
}, 120_000);
