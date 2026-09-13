import express from "express";
import cors from "cors";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { WorldRoom } from "./rooms/WorldRoom.js";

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
