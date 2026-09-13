import { Encoder } from "@colyseus/schema";
import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WorldRoom } from "./rooms/WorldRoom.js";
import { createLiveEventSource, describeStatus } from "./tiktok/index.js";
import { liveBus } from "./live-bus.js";

/**
 * El buffer por defecto de @colyseus/schema no alcanza para este mundo.
 *
 * Cada avatar lleva su `avatarUrl` del CDN de TikTok, que son ~274 bytes de URL
 * firmada. Con el tope de 80 avatares eso solo ya son ~21 KB, más el resto del
 * estado, la fila y la votación.
 *
 * Cuando se pasa, el servidor NO puede enviar el estado y falla en silencio: el
 * cliente se conecta bien, no hay ningún error del lado del navegador, y la plaza
 * se ve completamente vacía aunque el servidor tenga 40 personas adentro.
 *
 * Tiene que ejecutarse ANTES de crear el servidor.
 */
Encoder.BUFFER_SIZE = 256 * 1024;

const port = Number(process.env.PORT || 2567);

const gameServer = new Server({
  transport: new WebSocketTransport(),
  express: (app) => {
    app.use(cors());
    app.use(express.json());

    app.get("/health", (_req, res) => {
      res.json({ status: "ok" });
    });

    /**
     * Inyecta un comentario como si lo hubiera escrito alguien del live.
     *
     * En modo `fake` el simulador manda comentarios al azar y no hay forma de
     * probar un comando concreto. Esto lo resuelve: `npm run say -- "!fila"`.
     *
     * Solo en desarrollo: en producción sería un agujero para que cualquiera
     * ejecute comandos de host.
     */
    if (process.env.NODE_ENV !== "production") {
      app.post("/dev/say", (req, res) => {
        const comment = String(req.body?.comment ?? "").trim();
        if (!comment) {
          res.status(400).json({ error: "falta 'comment'" });
          return;
        }

        const nickname = String(req.body?.nickname ?? "Prueba");
        // Con `host: true` el comentario se atribuye a tu cuenta de TikTok, así
        // se pueden probar los comandos de host sin estar en vivo.
        const userId = req.body?.host
          ? (process.env.HOST_TIKTOK_USER_ID ?? "dev_host")
          : `dev_${nickname.toLowerCase()}`;

        liveBus.publish({
          type: "chat",
          userId,
          uniqueId: nickname.toLowerCase(),
          nickname,
          avatarUrl: "",
          ts: Date.now(),
          payload: { comment },
        });

        console.log(`[dev] ${nickname}${req.body?.host ? " (host)" : ""}: ${comment}`);
        res.json({ ok: true, comment, userId });
      });
    }
  },
});

gameServer.define("world", WorldRoom);

await gameServer.listen(port);
console.log(`🎮 Game server listening on http://localhost:${port}`);

// El ingest publica en el bus; la WorldRoom se suscribe y convierte cada evento en un avatar.
const liveSource = createLiveEventSource();
liveSource.onStatus((status) => console.log(`[tiktok:${liveSource.kind}] ${describeStatus(status)}`));

let eventCount = 0;
liveSource.onEvent((event) => {
  eventCount++;
  liveBus.publish(event);
});
setInterval(() => {
  if (eventCount > 0) {
    console.log(`[tiktok:${liveSource.kind}] ${eventCount} eventos en el último minuto`);
    eventCount = 0;
  }
}, 60_000).unref();

await liveSource.start();

// Cerrar el ingest vía Colyseus, NO con process.on("SIGTERM").
// Registrar un handler propio de señal REEMPLAZA el comportamiento por defecto de
// Node (terminar el proceso): el server se quedaba vivo reteniendo el puerto, y
// `tsx watch` esperaba para siempre a que muriera. Un reinicio y no volvía nunca.
gameServer.onShutdown(() => liveSource.stop());
