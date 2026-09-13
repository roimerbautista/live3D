import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WorldRoom } from "./rooms/WorldRoom.js";
import { createLiveEventSource, describeStatus } from "./tiktok/index.js";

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

// Fase 1: los eventos ya entran al servidor. Por ahora solo se cuentan —
// en la Fase 2 la WorldRoom los convierte en avatares.
const liveSource = createLiveEventSource();
liveSource.onStatus((status) => console.log(`[tiktok:${liveSource.kind}] ${describeStatus(status)}`));

let eventCount = 0;
liveSource.onEvent(() => eventCount++);
setInterval(() => {
  if (eventCount > 0) {
    console.log(`[tiktok:${liveSource.kind}] ${eventCount} eventos en el último minuto`);
    eventCount = 0;
  }
}, 60_000).unref();

await liveSource.start();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => void liveSource.stop());
}
