import { PLACES, Place } from "./world.js";

export type ParsedCommand =
  | { type: "ir"; placeId: string; placeName: string }
  | { type: "seguirme" }
  | { type: "parar" }
  | { type: "bailar" }
  | { type: "saltar" }
  | { type: "saludar" }
  | { type: "color"; color: number }
  | { type: "fila" }
  | { type: "siguiente" }
  | {
      type: "votar";
      question: string;
      labelA: string;
      placeA: string;
      labelB: string;
      placeB: string;
      durationSec: number;
    }
  | { type: "limpiar" };

/** Paleta accesible para el comando !color <1-10> */
export const COLOR_PALETTE: readonly number[] = [
  0xef4444, // 1: Rojo
  0x3b82f6, // 2: Azul
  0x10b981, // 3: Verde esmeralda
  0xf59e0b, // 4: Amarillo / Ámbar
  0xec4899, // 5: Rosa
  0x8b5cf6, // 6: Morado / Violeta
  0x06b6d4, // 7: Celeste / Cyan
  0xf97316, // 8: Naranja
  0x14b8a6, // 9: Turquesa
  0xffffff, // 10: Blanco
] as const;

const COLOR_NAMES: Record<string, number> = {
  rojo: 0xef4444,
  red: 0xef4444,
  azul: 0x3b82f6,
  blue: 0x3b82f6,
  verde: 0x10b981,
  green: 0x10b981,
  amarillo: 0xf59e0b,
  yellow: 0xf59e0b,
  rosa: 0xec4899,
  rosado: 0xec4899,
  pink: 0xec4899,
  morado: 0x8b5cf6,
  violeta: 0x8b5cf6,
  purple: 0x8b5cf6,
  naranja: 0xf97316,
  orange: 0xf97316,
  celeste: 0x06b6d4,
  cyan: 0x06b6d4,
  turquesa: 0x14b8a6,
  blanco: 0xffffff,
  white: 0xffffff,
  negro: 0x1e293b,
  black: 0x1e293b,
  dorado: 0xfbbf24,
  gold: 0xfbbf24,
};

/** Mapeo de sinónimos y faltas de ortografía comunes hacia el id de lugar. */
const PLACE_SYNONYMS: Record<string, string> = {
  // Fuente / Plaza central
  fuente: "fuente",
  "la fuente": "fuente",
  fuenteee: "fuente",
  fuentee: "fuente",
  agua: "fuente",
  centro: "fuente",
  plaza: "fuente",
  plasa: "fuente",
  "la plaza": "fuente",

  // Escenario
  escenario: "escenario",
  "el escenario": "escenario",
  escenareo: "escenario",
  tarima: "escenario",
  teatro: "escenario",
  show: "escenario",

  // Bancos
  bancos: "bancos",
  "los bancos": "bancos",
  banco: "bancos",
  el_banco: "bancos",
  asiento: "bancos",
  asientos: "bancos",
  silla: "bancos",
  sillas: "bancos",

  // Árboles
  arboles: "arboles",
  "los arboles": "arboles",
  arbol: "arboles",
  parque: "arboles",
  bosque: "arboles",
  pasto: "arboles",

  // Entrada
  entrada: "entrada",
  "la entrada": "entrada",
  puerta: "entrada",
  inicio: "entrada",
  spawn: "entrada",
  salida: "entrada",
};

/**
 * Normaliza texto quitando tildes, signos y reduciendo a minúsculas.
 */
export function normalizeText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Resuelve un texto hacia un lugar conocido de PLACES con tolerancia a errores de tipeo.
 */
export function resolvePlace(rawPlace: string): Place | null {
  const norm = normalizeText(rawPlace);
  if (!norm) return null;

  // 1. Coincidencia directa por sinónimos
  const mappedId = PLACE_SYNONYMS[norm];
  if (mappedId) {
    const found = PLACES.find((p) => p.id === mappedId);
    if (found) return found;
  }

  // 2. Coincidencia directa por ID o label exacto
  const exact = PLACES.find((p) => p.id === norm || normalizeText(p.label) === norm);
  if (exact) return exact;

  // 3. Coincidencia por subcadena solo si la entrada es corta (< 25 caracteres)
  if (norm.length < 25) {
    for (const [synonym, placeId] of Object.entries(PLACE_SYNONYMS)) {
      if (norm.includes(synonym) || (norm.length >= 3 && synonym.includes(norm))) {
        const found = PLACES.find((p) => p.id === placeId);
        if (found) return found;
      }
    }
  }

  return null;
}

/**
 * Parsea un comentario de chat. Si es un comando válido retorna su estructura;
 * si es chat normal devuelve null.
 */
export function parseCommand(rawText: string, isHost: boolean = false): ParsedCommand | null {
  if (!rawText || typeof rawText !== "string") return null;

  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const hasPrefix = trimmed.startsWith("!") || trimmed.startsWith("/");
  const cleaned = hasPrefix ? trimmed.slice(1).trim() : trimmed;
  const norm = normalizeText(cleaned);

  if (!norm) return null;

  // 1. Comandos de host.
  //
  // Va `isHost`, NO `isHost || hasPrefix`: con el `||`, cualquier espectador que
  // escribiera "!siguiente" avanzaba la fila, "!limpiar" borraba todas las burbujas
  // de la transmisión y "!votar" lanzaba una votación. En un live con desconocidos
  // eso lo encuentra alguien el primer día.
  if (isHost && hasPrefix) {
    if (norm === "siguiente" || norm === "next" || norm === "sig" || norm === "avanzar") {
      return { type: "siguiente" };
    }

    if (norm === "limpiar" || norm === "clear" || norm === "borrar") {
      return { type: "limpiar" };
    }

    if (norm.startsWith("votar") || norm.startsWith("vote") || norm.startsWith("encuesta")) {
      return parseVoteCommand(cleaned, norm);
    }
  }

  // De acá en adelante todo exige prefijo explícito (! o /).
  //
  // Sin esto, comentarios normales disparaban acciones: "hola" y "chau" hacían
  // saludar, "fiesta" hacía bailar, y "colores lindos" o "ropa nueva" te cambiaban
  // el color del avatar. En un live la mayoría de los comentarios son de una sola
  // palabra, así que pasaba todo el tiempo.
  if (!hasPrefix) return null;

  // 2. Comandos de movimiento explícitos
  if (
    norm.startsWith("ir ") ||
    norm.startsWith("anda ") ||
    norm.startsWith("ve ") ||
    norm.startsWith("goto ") ||
    norm.startsWith("caminar ") ||
    norm.startsWith("camina ") ||
    norm === "ir"
  ) {
    const rawTarget = norm.replace(/^(ir|anda|ve|goto|caminar|camina)(\s+a|\s+al|\s+hacia)?\s*/i, "");
    const place = resolvePlace(rawTarget) || PLACES[0]; // fallback a fuente si no especificó
    return {
      type: "ir",
      placeId: place.id,
      placeName: place.label,
    };
  }

  // 3. Seguir al host / Parar
  if (
    norm === "seguirme" ||
    norm === "seguime" ||
    norm === "sigueme" ||
    norm === "seguir" ||
    norm === "follow" ||
    norm === "acompaname"
  ) {
    return { type: "seguirme" };
  }

  if (
    norm === "parar" ||
    norm === "para" ||
    norm === "stop" ||
    norm === "quedate" ||
    norm === "alto" ||
    norm === "detente"
  ) {
    return { type: "parar" };
  }

  // 4. Emotes
  if (norm === "bailar" || norm === "baila" || norm === "baile" || norm === "dance" || norm === "fiesta") {
    return { type: "bailar" };
  }

  if (norm === "saltar" || norm === "salta" || norm === "salto" || norm === "jump" || norm === "brincar" || norm === "brinca") {
    return { type: "saltar" };
  }

  if (norm === "saludar" || norm === "saluda" || norm === "saludo" || norm === "wave" || norm === "hola" || norm === "chau" || norm === "adios") {
    return { type: "saludar" };
  }

  // 5. Color / Ropa
  // Token exacto, no `startsWith`: con startsWith, "!colores" o "!ropaje" también
  // entraban acá.
  const parts = norm.split(/\s+/);
  const head = parts[0] ?? "";
  if (head === "color" || head === "ropa" || head === "skin" || head === "tinte") {
    const arg = parts[1]?.toLowerCase();
    let chosenColor = COLOR_PALETTE[Math.floor(Math.random() * COLOR_PALETTE.length)]!;

    if (arg) {
      // 1..10
      const num = parseInt(arg, 10);
      if (!isNaN(num) && num >= 1 && num <= COLOR_PALETTE.length) {
        chosenColor = COLOR_PALETTE[num - 1]!;
      } else if (COLOR_NAMES[arg] !== undefined) {
        chosenColor = COLOR_NAMES[arg]!;
      } else if (/^#?[0-9a-f]{6}$/i.test(arg)) {
        chosenColor = parseInt(arg.replace("#", ""), 16);
      }
    }

    return { type: "color", color: chosenColor };
  }

  // 6. Fila para hablar
  if (
    norm === "fila" ||
    norm === "cola" ||
    norm === "line" ||
    norm === "queue" ||
    norm === "turno" ||
    norm === "pedir fila"
  ) {
    return { type: "fila" };
  }

  // 7. Si alguien escribió directo el nombre del lugar con prefijo (ej. "!plaza", "!fuente")
  if (hasPrefix && norm.length <= 15) {
    const directPlace = resolvePlace(norm);
    if (directPlace) {
      return {
        type: "ir",
        placeId: directPlace.id,
        placeName: directPlace.label,
      };
    }
  }

  return null;
}

/**
 * Parsea argumentos del comando votar:
 * Ejemplos aceptados:
 * - !votar ¿helado o pizza? SI=plaza NO=escenario
 * - !votar SI=fuente NO=escenario
 * - !votar helado=fuente pizza=escenario
 */
function parseVoteCommand(cleaned: string, norm: string): ParsedCommand {
  const content = norm.replace(/^(votar|vote|encuesta)\s*/i, "").trim();
  const rawContent = cleaned.replace(/^(votar|vote|encuesta)\s*/i, "").trim();

  // Valores por defecto
  let question = "¡Hora de votar!";
  let labelA = "SI";
  let placeA = "fuente";
  let labelB = "NO";
  let placeB = "escenario";
  const durationSec = 30;

  if (!content) {
    return {
      type: "votar",
      question,
      labelA,
      placeA,
      labelB,
      placeB,
      durationSec,
    };
  }

  // Buscar parejas clave=valor (ej. SI=plaza NO=parque)
  const pairMatches = Array.from(content.matchAll(/([a-zA-Z0-9_]+)\s*=\s*([a-zA-Z0-9_]+)/g));

  if (pairMatches.length >= 2) {
    const first = pairMatches[0]!;
    const second = pairMatches[1]!;

    labelA = first[1]!.toUpperCase();
    const resolvedA = resolvePlace(first[2]!);
    if (resolvedA) placeA = resolvedA.id;

    labelB = second[1]!.toUpperCase();
    const resolvedB = resolvePlace(second[2]!);
    if (resolvedB) placeB = resolvedB.id;

    // La pregunta es lo que está antes de la primera pareja en rawContent
    const rawQuestionPart = rawContent.slice(0, first.index).trim();
    if (rawQuestionPart) {
      question = rawQuestionPart.replace(/^[¿?]+|[¿?]+$/g, "").trim();
    }
  } else if (rawContent.includes("?")) {
    const q = rawContent.replace(/^[¿?]+|[¿?]+$/g, "").trim();
    if (q) question = q;
  }

  // Evitar que ambas opciones apunten al mismo lugar
  if (placeA === placeB) {
    placeB = placeA === "fuente" ? "escenario" : "fuente";
  }

  return {
    type: "votar",
    question,
    labelA,
    placeA,
    labelB,
    placeB,
    durationSec,
  };
}
