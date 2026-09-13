import test from "node:test";
import assert from "node:assert/strict";
import { parseCommand, resolvePlace } from "./commands.js";

test("resolvePlace resuelve lugares y errores comunes", () => {
  assert.equal(resolvePlace("plaza")?.id, "fuente");
  assert.equal(resolvePlace("plasa")?.id, "fuente");
  assert.equal(resolvePlace("la fuente")?.id, "fuente");
  assert.equal(resolvePlace("fuenteee")?.id, "fuente");
  assert.equal(resolvePlace("el escenario")?.id, "escenario");
  assert.equal(resolvePlace("tarima")?.id, "escenario");
  assert.equal(resolvePlace("bancos")?.id, "bancos");
  assert.equal(resolvePlace("los bancos")?.id, "bancos");
  assert.equal(resolvePlace("árboles")?.id, "arboles");
  assert.equal(resolvePlace("arbol")?.id, "arboles");
  assert.equal(resolvePlace("la entrada")?.id, "entrada");
});

test("parseCommand: movimiento con !ir y variantes", () => {
  assert.deepEqual(parseCommand("/Bailá"), { type: "bailar" });
  assert.deepEqual(parseCommand("!ir  La Plaza"), { type: "ir", placeId: "fuente", placeName: "la fuente" });
  assert.deepEqual(parseCommand("!ir fuente"), { type: "ir", placeId: "fuente", placeName: "la fuente" });
  assert.deepEqual(parseCommand("!ir al escenario"), { type: "ir", placeId: "escenario", placeName: "el escenario" });
  assert.deepEqual(parseCommand("/anda a los bancos"), { type: "ir", placeId: "bancos", placeName: "los bancos" });
  assert.deepEqual(parseCommand("!ve a los arboles"), { type: "ir", placeId: "arboles", placeName: "los árboles" });
  assert.deepEqual(parseCommand("!camina hacia la entrada"), { type: "ir", placeId: "entrada", placeName: "la entrada" });
  assert.deepEqual(parseCommand("!plaza"), { type: "ir", placeId: "fuente", placeName: "la fuente" });
});

test("parseCommand: seguirme y parar", () => {
  assert.deepEqual(parseCommand("!SEGUIME"), { type: "seguirme" });
  assert.deepEqual(parseCommand("!seguirme"), { type: "seguirme" });
  assert.deepEqual(parseCommand("/sigueme"), { type: "seguirme" });
  assert.deepEqual(parseCommand("!follow"), { type: "seguirme" });
  assert.deepEqual(parseCommand("!parar"), { type: "parar" });
  assert.deepEqual(parseCommand("/para"), { type: "parar" });
  assert.deepEqual(parseCommand("!stop"), { type: "parar" });
  assert.deepEqual(parseCommand("!quedate"), { type: "parar" });
});

test("parseCommand: emotes (bailar, saltar, saludar)", () => {
  assert.deepEqual(parseCommand("!bailar"), { type: "bailar" });
  assert.deepEqual(parseCommand("!baila"), { type: "bailar" });
  assert.deepEqual(parseCommand("/baile"), { type: "bailar" });
  assert.deepEqual(parseCommand("!dance"), { type: "bailar" });
  assert.deepEqual(parseCommand("!saltar"), { type: "saltar" });
  assert.deepEqual(parseCommand("!salta"), { type: "saltar" });
  assert.deepEqual(parseCommand("/jump"), { type: "saltar" });
  assert.deepEqual(parseCommand("!saludar"), { type: "saludar" });
  assert.deepEqual(parseCommand("!saluda"), { type: "saludar" });
  assert.deepEqual(parseCommand("!hola"), { type: "saludar" });
  assert.deepEqual(parseCommand("/wave"), { type: "saludar" });
});

test("parseCommand: color y personalización", () => {
  assert.deepEqual(parseCommand("!color 1"), { type: "color", color: 0xef4444 });
  assert.deepEqual(parseCommand("!color azul"), { type: "color", color: 0x3b82f6 });
  assert.deepEqual(parseCommand("/ropa verde"), { type: "color", color: 0x10b981 });
  assert.deepEqual(parseCommand("!skin #ff00ff"), { type: "color", color: 0xff00ff });
});

test("parseCommand: fila para hablar", () => {
  assert.deepEqual(parseCommand("!fila"), { type: "fila" });
  assert.deepEqual(parseCommand("/cola"), { type: "fila" });
  assert.deepEqual(parseCommand("!line"), { type: "fila" });
  assert.deepEqual(parseCommand("!turno"), { type: "fila" });
});

test("parseCommand: comandos de host (siguiente, votar, limpiar)", () => {
  assert.deepEqual(parseCommand("!siguiente", true), { type: "siguiente" });
  assert.deepEqual(parseCommand("/next", true), { type: "siguiente" });
  assert.deepEqual(parseCommand("!sig", true), { type: "siguiente" });
  assert.deepEqual(parseCommand("!limpiar", true), { type: "limpiar" });

  const voteResult = parseCommand("!votar ¿Qué comemos? PIZZA=fuente HAMBURGUESA=escenario", true);
  assert.ok(voteResult && voteResult.type === "votar");
  assert.equal(voteResult.question, "Qué comemos");
  assert.equal(voteResult.labelA, "PIZZA");
  assert.equal(voteResult.placeA, "fuente");
  assert.equal(voteResult.labelB, "HAMBURGUESA");
  assert.equal(voteResult.placeB, "escenario");

  const voteSimple = parseCommand("!votar SI=plaza NO=escenario", true);
  assert.ok(voteSimple && voteSimple.type === "votar");
  assert.equal(voteSimple.labelA, "SI");
  assert.equal(voteSimple.labelB, "NO");
});

test("parseCommand: comentarios comunes no son comandos (devuelve null)", () => {
  assert.equal(parseCommand("hola a todos"), null);
  assert.equal(parseCommand("jajaja que buen stream"), null);
  assert.equal(parseCommand("saludos desde México!"), null);
  assert.equal(parseCommand("te sigo crack"), null);
  assert.equal(parseCommand(""), null);
});
