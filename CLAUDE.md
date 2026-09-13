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
> Mantener esta lista sincronizada con los `scripts` del `package.json` raíz.
```
npm run dev          # server :2567 + client :5173  (compila shared antes, vía predev)
npm run dev:server
npm run dev:client
npm run typecheck
npm run build
npm run clean        # borra los dist de los 3 paquetes
npm run test                      # suite de tests (node --test)
npm run tiktok:whoami -- @usuario # tu userId de TikTok, para HOST_TIKTOK_USER_ID
npm run tiktok:test               # simulador: eventos falsos por consola
npm run tiktok:test -- @usuario   # live real
npm run tiktok:test -- --raw      # además vuelca el objeto crudo
```

**`@live3d/shared` se consume compilado** (`dist/`), no desde `src/`. `predev` lo compila antes
de arrancar, y `build`/`typecheck` lo construyen primero.
Si aparece `Cannot find module '@live3d/shared'`, corré `npm run build -w @live3d/shared`.

**Si tocás algo de `shared`, reiniciá `npm run dev`.** No está en watch a propósito: `tsc --watch`
reescribe `dist/` al arrancar y eso hacía que `tsx watch` reiniciara el server antes de terminar
de bootear, dejándolo colgado sin escuchar nunca.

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
- **Las fotos de perfil de TikTok se pueden cargar directo** (el CDN manda
  `Access-Control-Allow-Origin: *`), pero la URL viene **firmada y vence en ~2 días**
  (`x-expires` en el query string). Por eso el servidor la refresca con cada evento y
  **nunca se persiste en la DB**: se guarda el `userId` y se vuelve a pedir. Todo avatar
  tiene respaldo (cuadrado del color de la persona + inicial) por si la carga falla:
  un avatar invisible es peor que uno feo.
- Phaser 4 ≠ Phaser 3. Los tutoriales viejos usan pipelines v3 que ya no existen.
- **Las variables `VITE_*` salen del `.env` de la raíz**, no de `packages/client/`. Eso lo
  habilita `envDir` en `vite.config.ts`: sin eso quedan `undefined` en silencio y el cliente
  cae al fallback de localhost incluso en producción.
- **El movimiento se aplica en el tick fijo del servidor (20 Hz), nunca al recibir el mensaje.**
  Aplicarlo por mensaje ata la velocidad a los FPS del cliente. El cliente manda la intención
  solo cuando cambia, incluido el `{x:0,y:0}` al soltar la tecla.
- Colyseus 0.18: usar `this.state = ...` y `setFixedTimestep(cb, hz)`. `setState()` y
  `setSimulationInterval()` están deprecados.
- Cualquier comparación contra un secreto del `.env` tiene que rechazar el valor vacío primero:
  con la variable sin definir, `undefined === undefined` da `true` y todos entran como host.
- **`concurrently` necesita `--raw` para que `tsx watch` funcione** (en Windows al menos). Sin
  `--raw`, el proceso hijo del server queda vivo pero nunca escucha ni imprime nada: parece que
  no arrancó y no hay ningún error. Se pierden los prefijos de color, y vale la pena.
- **Nunca registrar `process.on("SIGINT"/"SIGTERM")` en el server.** Poner un handler propio
  reemplaza el comportamiento por defecto de Node (terminar), así que el proceso sobrevive
  reteniendo el puerto y `tsx watch` espera para siempre. Para limpiar al cerrar, usar
  `gameServer.onShutdown(...)`.
- **Los userId de TikTok tienen 19 dígitos: nunca los toques como `number`.** Si salen de
  JSON (por ejemplo `roomInfo.owner.id`) llegan **redondeados** y el valor se ve válido pero
  es incorrecto; comparado contra el `user.id` del protobuf nunca coincide y no hay ningún
  error que lo explique. Los del protobuf ya vienen como string exacto: usar esos.
- **Los permisos de host se chequean en dos lugares** (el parser y `executeCommand`), a
  propósito. Un permiso que vive en un solo `if` es un permiso que se pierde en el próximo
  refactor — y acá el costo es que un espectador cualquiera avance la fila o borre las
  burbujas en pleno live.
- **Todo comando exige prefijo `!` o `/`.** Sin eso, comentarios comunes de una palabra
  ("hola", "fiesta") disparaban acciones, y en un live la mayoría de los comentarios son así.
- **`enableExtendedGiftInfo: true` rompe la conexión con TikTok**: pega a un endpoint de Euler
  Stream que exige plan Business. El error dice "Failed to sign a request" y parece un problema
  de auth, pero es esa sola opción. El costo en diamantes ya viene en `gift.diamondCount`.
