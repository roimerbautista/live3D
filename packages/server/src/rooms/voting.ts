import { PLACES, PlayerState, WorldState } from "@live3d/shared";

export class VotingManager {
  /**
   * Inicia una nueva votación en vivo.
   */
  startVote(
    world: WorldState,
    question: string,
    labelA: string,
    placeA: string,
    labelB: string,
    placeB: string,
    durationSec: number = 30
  ): void {
    world.vote.active = true;
    world.vote.question = question;
    world.vote.labelA = labelA;
    world.vote.placeA = placeA;
    world.vote.labelB = labelB;
    world.vote.placeB = placeB;
    world.vote.countA = 0;
    world.vote.countB = 0;
    world.vote.winner = "";
    world.vote.endsAt = Date.now() + durationSec * 1000;
  }

  /**
   * Finaliza la votación manualmente.
   */
  stopVote(world: WorldState): void {
    if (!world.vote.active) return;
    this.concludeVote(world);
  }

  /**
   * Actualiza el conteo en vivo según la posición física de los avatares en el mapa.
   */
  tick(world: WorldState, players: Map<string, PlayerState>, now: number): void {
    if (!world.vote.active) return;

    const locA = PLACES.find((p) => p.id === world.vote.placeA);
    const locB = PLACES.find((p) => p.id === world.vote.placeB);

    let countA = 0;
    let countB = 0;

    for (const player of players.values()) {
      let zone = "";

      if (locA) {
        const distA = Math.hypot(player.x - locA.x, player.y - locA.y);
        if (distA <= locA.radius) {
          zone = "a";
          countA++;
        }
      }

      if (!zone && locB) {
        const distB = Math.hypot(player.x - locB.x, player.y - locB.y);
        if (distB <= locB.radius) {
          zone = "b";
          countB++;
        }
      }

      player.voteZone = zone;
    }

    world.vote.countA = countA;
    world.vote.countB = countB;

    if (now >= world.vote.endsAt) {
      this.concludeVote(world);
    }
  }

  private concludeVote(world: WorldState): void {
    world.vote.active = false;
    if (world.vote.countA > world.vote.countB) {
      world.vote.winner = "a";
    } else if (world.vote.countB > world.vote.countA) {
      world.vote.winner = "b";
    } else {
      world.vote.winner = "empate";
    }
  }
}
