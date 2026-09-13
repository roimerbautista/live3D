/**
 * Geometría del mundo. Vive en `shared` porque el servidor la usa para colisión y
 * spawns, y el cliente para dibujar: si se desincronizan, los avatares caminan
 * atravesando cosas que en pantalla se ven sólidas.
 *
 * Fase 2 es solo la plaza. En la Fase 6 esto lo reemplaza el .tmj de Tiled y estas
 * constantes pasan a salir del mapa.
 */
export const TILE_SIZE = 32;
export const WORLD_COLS = 40;
export const WORLD_ROWS = 40;
export const WORLD_WIDTH = TILE_SIZE * WORLD_COLS; // 1280
export const WORLD_HEIGHT = TILE_SIZE * WORLD_ROWS; // 1280

/** Píxeles por segundo. */
export const WALK_SPEED = 130;
export const HOST_SPEED = 170;

/** Tickrate fijo del servidor. También es el dt con el que predice el cliente. */
export const TICK_RATE = 20;

export interface Place {
  id: string;
  /** Cómo lo escribe la gente en el chat (Fase 3: `!ir plaza`). */
  label: string;
  x: number;
  y: number;
  /** Radio en px donde se considera que "llegaste". */
  radius: number;
}

/**
 * Lugares con nombre. El wander de los avatares los usa como destino, y en la Fase 3
 * son los destinos válidos de `!ir <lugar>`.
 */
export const PLACES: readonly Place[] = [
  // Radio ancho a propósito: el centro es la fuente (sólida), así que los destinos
  // válidos caen en un anillo alrededor. Angosto = todos apretados contra el borde.
  { id: "fuente", label: "la fuente", x: 640, y: 640, radius: 165 },
  { id: "escenario", label: "el escenario", x: 640, y: 320, radius: 130 },
  { id: "bancos", label: "los bancos", x: 330, y: 760, radius: 120 },
  { id: "arboles", label: "los árboles", x: 960, y: 800, radius: 140 },
  { id: "entrada", label: "la entrada", x: 640, y: 1120, radius: 130 },
] as const;

/** Zona donde caen los que recién aparecen: cerca de la entrada, no arriba del host. */
export const SPAWN = { x: 640, y: 1050, radius: 120 };

/** Obstáculos sólidos, en píxeles. Rectángulos porque alcanza y es barato de chequear. */
export interface SolidRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SOLIDS: readonly SolidRect[] = [
  // La fuente del centro
  { x: 580, y: 580, w: 120, h: 120 },
  // El escenario
  { x: 540, y: 250, w: 200, h: 110 },
  // Cantero de árboles
  { x: 900, y: 740, w: 130, h: 130 },
  // Bancos
  { x: 270, y: 700, w: 120, h: 30 },
  { x: 270, y: 810, w: 120, h: 30 },
] as const;

/** Margen para que los avatares no se peguen al borde del mundo. */
export const WORLD_PADDING = 24;
