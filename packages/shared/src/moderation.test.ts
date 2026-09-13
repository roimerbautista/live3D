import test from "node:test";
import assert from "node:assert/strict";
import { filterProfanity, truncateText, sanitizeNickname, isBannedUser } from "./moderation.js";

test("filterProfanity censura palabras de la lista", () => {
  const result1 = filterProfanity("hola pedazo de mierda");
  assert.equal(result1.hasProfanity, true);
  assert.ok(result1.clean.includes("******"));

  const result2 = filterProfanity("buen live amigo");
  assert.equal(result2.hasProfanity, false);
  assert.equal(result2.clean, "buen live amigo");
});

test("truncateText corta strings largos a 60 caracteres", () => {
  const shortText = "Hola a todos";
  assert.equal(truncateText(shortText), "Hola a todos");

  const longText = "Este es un comentario excesivamente largo que sobrepasa el límite estricto de sesenta caracteres permitidos en la pantalla";
  const truncated = truncateText(longText, 60);
  assert.ok(truncated.length <= 60);
  assert.ok(truncated.endsWith("…"));
});

test("sanitizeNickname limpia saltos de línea y longitud", () => {
  assert.equal(sanitizeNickname("Juan\n\tPerez"), "Juan Perez");
  assert.equal(sanitizeNickname(""), "anónimo");
});

test("isBannedUser detecta usuarios en lista negra", () => {
  const banned = new Set(["user_bad_123", "troll_99"]);
  assert.equal(isBannedUser("user_bad_123", banned), true);
  assert.equal(isBannedUser("user_good", banned), false);
  assert.equal(isBannedUser("", banned), false);
});
