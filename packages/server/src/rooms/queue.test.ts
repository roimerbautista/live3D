import test from "node:test";
import assert from "node:assert/strict";
import { Behavior, PlayerState, WorldState } from "@live3d/shared";
import { QueueManager } from "./queue.js";

test("QueueManager: agrega participantes y activa orador", () => {
  const qm = new QueueManager();
  const world = new WorldState();
  const players = new Map<string, PlayerState>();

  const p1 = new PlayerState();
  p1.avatarId = "user_1";
  p1.nickname = "Alice";
  players.set("user_1", p1);

  const p2 = new PlayerState();
  p2.avatarId = "user_2";
  p2.nickname = "Bob";
  players.set("user_2", p2);

  // 1. Agregar primer participante -> se vuelve orador inmediato
  qm.addToQueue(world, "user_1", p1, "Hola a todos!");
  assert.equal(world.queue.order.length, 1);
  assert.equal(world.queue.speakingId, "user_1");
  assert.equal(world.queue.speakingText, "Hola a todos!");
  assert.equal(p1.queuePos, 0);
  assert.equal(p1.behavior, Behavior.IN_QUEUE);

  // 2. Agregar segundo participante -> queda esperando en posición 1
  qm.addToQueue(world, "user_2", p2, "Quiero hablar");
  assert.equal(world.queue.order.length, 2);
  assert.equal(world.queue.speakingId, "user_1"); // sigue hablando Alice
  assert.equal(p2.queuePos, 1);

  // 3. Re-agregar no debe duplicar en fila
  qm.addToQueue(world, "user_2", p2, "Repito turno");
  assert.equal(world.queue.order.length, 2);
});

test("QueueManager: avanzar fila rota oradores correctamente", () => {
  const qm = new QueueManager();
  const world = new WorldState();
  const players = new Map<string, PlayerState>();

  const p1 = new PlayerState();
  p1.avatarId = "u1";
  p1.nickname = "User 1";
  players.set("u1", p1);

  const p2 = new PlayerState();
  p2.avatarId = "u2";
  p2.nickname = "User 2";
  players.set("u2", p2);

  qm.addToQueue(world, "u1", p1, "Primero");
  qm.addToQueue(world, "u2", p2, "Segundo");

  // Avanzar
  qm.advanceQueue(world, players);
  assert.equal(world.queue.speakingId, "u2");
  assert.equal(p1.queuePos, -1);
  assert.equal(p1.behavior, Behavior.WANDER);
  assert.equal(p2.queuePos, 0);

  // Avanzar de nuevo -> fila vacía
  qm.advanceQueue(world, players);
  assert.equal(world.queue.speakingId, "");
  assert.equal(world.queue.order.length, 0);
  assert.equal(p2.queuePos, -1);
});

test("QueueManager: desconexión de alguien en medio de la fila compacta las posiciones", () => {
  const qm = new QueueManager();
  const world = new WorldState();
  const players = new Map<string, PlayerState>();

  const p1 = new PlayerState();
  p1.avatarId = "u1";
  players.set("u1", p1);

  const p2 = new PlayerState();
  p2.avatarId = "u2";
  players.set("u2", p2);

  const p3 = new PlayerState();
  p3.avatarId = "u3";
  players.set("u3", p3);

  qm.addToQueue(world, "u1", p1);
  qm.addToQueue(world, "u2", p2);
  qm.addToQueue(world, "u3", p3);

  // Desconectar al del medio (u2)
  qm.removeFromQueue(world, "u2", players);
  assert.equal(world.queue.order.length, 2);
  assert.equal(world.queue.order[0], "u1");
  assert.equal(world.queue.order[1], "u3");
  assert.equal(p3.queuePos, 1);
});
