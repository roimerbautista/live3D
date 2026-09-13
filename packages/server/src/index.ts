import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WorldRoom } from "./rooms/WorldRoom.js";
import { createLiveEventSource, describeStatus } from "./tiktok/index.js";
import { liveBus } from "./live-bus.js";

const port = Number(process.env.PORT || 2567);

const gameServer = new Server({
  transport: new WebSocketTransport(),
  express: (app) => {
    app.use(cors());
    app.use(express.json());

    app.get("/health", (_req, res) => {
      res.json({ status: "ok" });
    });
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
