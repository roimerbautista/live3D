# CLAUDE.md — live3D (nombre provisional)

## Qué es esto
**Mi ciudad 2D en vivo**, conectada a **TikTok LIVE**. El streamer (host) es un personaje adentro
del mundo y la cámara lo sigue. Los espectadores aparecen como avatares apenas comentan e
**interactúan con él** usando comandos del chat. Más adelante pueden loguearse para control fino
y "hacer su vida" (trabajar, plata, casa, auto).

Hay **tres vistas** y nunca hay que confundirlas:
1. **Vista del host** — la ventana del juego que se captura en OBS (Window Capture). La cámara
   sigue al host. Es lo que ve todo el live.
2. **Panel de host** — página aparte (celular o segundo monitor): moderar, avanzar la fila,
   disparar eventos. Todo lo que no sea moverse.
3. **Cliente jugador** — lo que abre cada viewer en su celular, con joystick. **Opcional y
   posterior**: la interacción principal es por comandos del chat.

## Stack (decidido, ver docs/DECISIONS.md)
- **Runtime**: Node 24 + TypeScript, npm workspaces (monorepo).
- **Servidor autoritativo**: Colyseus 0.18 (state sync binario) + Express (HTTP/auth).
- **Ingest TikTok**: `tiktok-live-connector` 2.4.x (paquete de zerodytrash).
- **Cliente/Overlay**: Phaser 4 + Vite.
- **Persistencia**: SQLite (`better-sqlite3`) con capa de repositorios. Nada de ORM pesado al inicio.
- **Mapa**: Tiled (`.tmj` JSON) + tilesets CC0 de Kenney.

## Estructura del repo
```
packages/
  shared/     tipos + constantes compartidas (eventos, schema de state, economía)
  server/     colyseus rooms, ingest tiktok, auth, db
  client/     phaser: modo "player" y modo "overlay" (misma build, distinta escena)
assets/       tilesets, spritesheets, mapas .tmj (ver docs/ASSETS.md)
docs/         plan, arquitectura, GDD, notas de API
```

## Comandos
> Aún no existen: se crean en Fase 0. Mantener esta lista sincronizada.
```
npm run dev          # server + client en paralelo
npm run dev:server
npm run dev:client
npm run tiktok:test  # conecta al live y logea eventos crudos por consola
npm run typecheck
npm run test
```

## Reglas de trabajo
- **El servidor es la única fuente de verdad.** El cliente nunca decide plata, colisión con
  triggers, ni resultado de un trabajo. El cliente manda intención (`move`, `interact`), no resultado.
- **Nunca hardcodear el username de TikTok ni la API key.** Todo sale de `.env` (ver `.env.example`).
- **Toda feature nueva tiene que funcionar solo con el chat**, sin login. Si exige el cliente web,
  es de Fase 5 o posterior. El login es una mejora, no la puerta de entrada (ADR-013).
- **Nada de input en la vista del host** más allá de moverse: el host está hablando al aire.
  Lo demás va al panel de host.
- **Un avatar por `userId` de TikTok**, no por `uniqueId` (el handle se puede cambiar). Guardar ambos.
- **Rate limits reales**: el sign server (Euler Stream) tiene tier gratis limitado. No reconectar en loop
  sin backoff. Ver `docs/TIKTOK.md`.
- **Assets**: solo CC0 al inicio. Si se mete algo CC-BY-SA hay que registrarlo en `docs/ASSETS.md`.
- Trabajar por fases de `docs/PLAN.md`. Cada fase tiene criterio de aceptación: no avanzar sin cumplirlo.
- Commits en español, imperativo corto: `feat: spawnear avatar al comentar`.

## Trampas conocidas (leer antes de debuggear)
- El video del live va **2–5 s atrasado**. Lo que el viewer ve en TikTok NO es el estado actual.
  Los comandos de chat toleran bien ese delay ("andá a la plaza" sigue teniendo sentido 4 s
  después); un joystick mirando el stream, no. Por eso el control fino vive en el navegador del
  jugador, nunca en la pantalla transmitida.
- `tiktok-live-connector` **solo funciona si el live está activo**. Para desarrollar hay que usar
  el **simulador de eventos** (Fase 1) — no depender de estar en vivo.
- Las URLs de avatar de TikTok expiran y son de CDN. No guardarlas como fuente de verdad:
  descargar/cachear o generar un avatar pixelado determinístico desde el `userId`.
- Phaser 4 ≠ Phaser 3. Los tutoriales viejos usan pipelines v3 que ya no existen.
