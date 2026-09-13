import { normalizeText } from "./commands.js";

/** Lista básica de palabras censuradas embebidas por defecto. */
export const DEFAULT_BANNED_WORDS: readonly string[] = [
  "puto",
  "puta",
  "mierda",
  "pendejo",
  "pendeja",
  "maricon",
  "marica",
  "concha",
  "hijo de puta",
  "hdp",
  "malparido",
  "gonorrea",
  "verga",
  "imbecil",
  "idiota",
  "estupido",
  "estupida",
  "bastardo",
  "perra",
  "zorra",
  "fuck",
  "shit",
  "bitch",
  "nigger",
  "nigga",
  "cunt",
  "whore",
  "asshole",
];

export interface ModerationResult {
  clean: string;
  hasProfanity: boolean;
}

/**
 * Filtra palabras ofensivas y las reemplaza por asteriscos.
 * Es tolerante a acentos, mayúsculas y espaciado.
 */
export function filterProfanity(
  text: string,
  customBannedWords?: readonly string[]
): ModerationResult {
  if (!text) return { clean: "", hasProfanity: false };

  const wordList = customBannedWords && customBannedWords.length > 0
    ? customBannedWords
    : DEFAULT_BANNED_WORDS;

  let result = text;
  let hasProfanity = false;

  for (const badWord of wordList) {
    const normBad = normalizeText(badWord);
    if (!normBad) continue;

    // Regex con límites de palabra para evitar censurar palabras inocentes
    // que contengan la subcadena por accidente
    const escaped = normBad.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|\\s|[.,!?;:])${escaped}($|\\s|[.,!?;:])`, "gi");

    if (regex.test(normalizeText(result))) {
      hasProfanity = true;
      // Reemplazo en el texto original preservando longitud
      const mask = "*".repeat(badWord.length);
      const replaceRegex = new RegExp(`\\b${escaped}\\b`, "gi");
      result = result.replace(replaceRegex, mask);
    }
  }

  return {
    clean: result,
    hasProfanity,
  };
}

/**
 * Trunca texto a un máximo de caracteres (por defecto 60) agregando "…" si supera.
 */
export function truncateText(text: string, maxLength: number = 60): string {
  if (!text) return "";
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trim()}…`;
}

/**
 * Sanitiza un nickname o handle para asegurar que no contenga caracteres de control o saltos de línea.
 */
export function sanitizeNickname(nickname: string): string {
  if (!nickname) return "anónimo";
  const cleaned = nickname.replace(/[\r\n\t]+/g, " ").trim();
  return truncateText(cleaned, 24);
}

/**
 * Verifica si un userId está en la lista negra de baneados.
 */
export function isBannedUser(userId: string, bannedSet?: Set<string>): boolean {
  if (!userId || !bannedSet) return false;
  return bannedSet.has(userId);
}
