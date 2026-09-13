import { Room, Client } from "colyseus";
import { WorldState, PlayerState, MoveIntent } from "@live3d/shared";

export class WorldRoom extends Room<{ state: WorldState }> {
  maxClients = 250;

  onCreate(_options: any) {
    this.setState(new WorldState());
    console.log("room created: WorldRoom initialized");

    this.onMessage("move", (client, data: MoveIntent) => {
      const player = this.state.players.get(client.sessionId);
      if (player) {
        const speed = 4;
        player.x += (data.x || 0) * speed;
        player.y += (data.y || 0) * speed;
      }
    });
  }

  onJoin(client: Client, options?: any) {
    console.log(`Player joined: ${client.sessionId}`);
    const player = new PlayerState();
    player.userId = options?.userId || client.sessionId;
    player.uniqueId = options?.uniqueId || `guest_${client.sessionId.slice(0, 4)}`;
    player.nickname = options?.nickname || player.uniqueId;
    player.x = 400;
    player.y = 300;
    player.isHost = options?.token === process.env.HOST_TOKEN;

    this.state.players.set(client.sessionId, player);
  }

  onLeave(client: Client, _code?: number) {
    console.log(`Player left: ${client.sessionId}`);
    this.state.players.delete(client.sessionId);
  }

  onDispose() {
    console.log("WorldRoom disposed");
  }
}
