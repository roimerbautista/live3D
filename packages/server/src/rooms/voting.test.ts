import test from "node:test";
import assert from "node:assert/strict";
import { PLACES, PlayerState, WorldState } from "@live3d/shared";
import { VotingManager } from "./voting.js";

test("VotingManager: inicia votación y cuenta jugadores en las zonas", () => {
  const vm = new VotingManager();
  const world = new WorldState();
  const players = new Map<string, PlayerState>();

  const placeA = PLACES.find((p) => p.id === "fuente")!;
  const placeB = PLACES.find((p) => p.id === "escenario")!;

  // Jugador 1 parado en la fuente
  const p1 = new PlayerState();
  p1.avatarId = "u1";
  p1.x = placeA.x;
  p1.y = placeA.y;
  players.set("u1", p1);

  // Jugador 2 parado en el escenario
  const p2 = new PlayerState();
  p2.avatarId = "u2";
  p2.x = placeB.x;
  p2.y = placeB.y;
  players.set("u2", p2);

  // Jugador 3 parado en el escenario también
  const p3 = new PlayerState();
  p3.avatarId = "u3";
  p3.x = placeB.x + 10;
  p3.y = placeB.y + 10;
  players.set("u3", p3);

  // Iniciar votación
  vm.startVote(world, "¿Pizza o Hamburguesa?", "PIZZA", "fuente", "BURGER", "escenario", 30);
  assert.equal(world.vote.active, true);
  assert.equal(world.vote.question, "¿Pizza o Hamburguesa?");

  // Tick de conteo
  vm.tick(world, players, Date.now());
  assert.equal(p1.voteZone, "a");
  assert.equal(p2.voteZone, "b");
  assert.equal(p3.voteZone, "b");
  assert.equal(world.vote.countA, 1);
  assert.equal(world.vote.countB, 2);

  // Concluir cuando expira el tiempo
  const future = Date.now() + 35_000;
  vm.tick(world, players, future);
  assert.equal(world.vote.active, false);
  assert.equal(world.vote.winner, "b"); // Ganó BURGER con 2 votos
});
