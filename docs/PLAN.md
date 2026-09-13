# Plan completo — mi ciudad en vivo

**Objetivo real del proyecto:** hacer lives en *mi ciudad* 2D, donde la gente que está mirando
se une al mundo e **interactúa conmigo**. Yo soy un personaje más adentro, no el operador.

Eso define todo lo demás:
- la **cámara me sigue a mí** → el mundo solo tiene que estar bueno donde yo estoy;
- la interacción con la gente es el producto, la economía tipo GTA es el *después*;
- el **login no es requisito**: el chat ya alcanza como control (Fase 3).

Estimación: algo mostrable en vivo en la **semana 2** (Fase 3). Producto completo, 8–12 semanas.

Regla: **ninguna fase se cierra sin cumplir su criterio de aceptación.**

---

## Fase 0 — Cimientos (1–2 días)

- [x] Monorepo npm workspaces: `packages/shared`, `packages/server`, `packages/client`.
- [x] TypeScript estricto + `npm run typecheck` en los 3 paquetes.
- [x] Vite en `client`, `tsx --watch` en `server`.
- [x] `.env` con `node --env-file` (Node 24 lo soporta nativo, no hace falta dotenv).
- [x] `npm run dev` levanta server (:2567) y client (:5173) juntos.
- [x] `git init` + primer commit.

**Aceptación:** `npm run dev` abre una pantalla Phaser con un cuadrado que se mueve con WASD y el
servidor Colyseus loguea "room created".

---

## Fase 1 — Ingest de TikTok + simulador (2–3 días)

- [x] `packages/server/src/tiktok/ingest.ts`: wrapper sobre `TikTokLiveConnection`.
- [x] Normalizar todo a un tipo propio en `shared`:
      `{ type, userId, uniqueId, nickname, avatarUrl, payload, ts }`
      con `type: chat | join | like | follow | share | gift`.
- [x] Reconexión con **backoff exponencial** (3s → 60s máx). Cada reconexión gasta cuota del
      sign server: sin backoff te quedás sin tier gratis en minutos.
- [x] `npm run tiktok:test -- @usuario` imprime los eventos normalizados por consola.
- [x] **Simulador** `fake-ingest.ts` con la misma interfaz: usuarios random comentando, ritmo
      configurable, y modo "tormenta" (500 eventos/s) para probar carga.
      Switch por `.env`: `TIKTOK_SOURCE=live|fake`.

**Aceptación:** con `TIKTOK_SOURCE=fake` sale un flujo constante de eventos sin tocar internet;
con `live` y un live real, salen los reales.

---

## Fase 2 — Mi ciudad mínima y yo adentro (3–5 días)

Todavía no se interactúa. El objetivo es verse.

- [x] Room de Colyseus `WorldRoom` con `state.players: MapSchema<PlayerState>`.
- [x] **Mi avatar**: entra con un token de host (`HOST_TOKEN` en `.env`), se mueve con WASD o
      joystick de mando, y es el único que tiene `isHost = true`.
- [x] **La cámara sigue al host** en la vista que se transmite. Zoom cómodo para ver ~15 personas.
- [x] Un mapa chico pero lindo: **una plaza**, no una ciudad. 40×40 tiles alcanza.
- [x] Cualquiera que comente en el live spawnea como avatar cerca de la plaza, con su nickname
      arriba, y vaga solo (waypoints) si nadie lo controla.
- [x] Despawn por inactividad (10 min sin eventos).
- [x] Captura en OBS: **Window Capture de la ventana del juego**, no browser source transparente.
      Más simple y más performante ahora que la escena es la principal, no un overlay.
      Guía completa en `docs/OBS.md` (falta que la pruebes en tu OBS).

**Aceptación:** abro el live, alguien comenta, y aparece caminando al lado mío con su nombre.

✅ **Cumplido** (13/09/2026). Verificado contra un live real: 21 personas reales en el mundo,
cada una con su foto de perfil de TikTok, sin duplicados. De regalo salió lo que no estaba en el
plan: fotos redondas de perfil y separación entre avatares para que no se apilen.

Plan detallado de la fase siguiente: `docs/plan/fase-3.md`.

---

## Fase 3 — Interacción por chat — *sin login* (4–6 días) ⭐

**Esta es la fase que hace que el proyecto exista.** Todo pasa por el chat de TikTok, así que
funciona para el 100% de la gente al instante, sin instalar ni loguear nada.

### Comandos
- [x] `!ir <lugar>` — camina hasta un punto nombrado del mapa (plaza, fuente, banco, escenario).
- [x] `!seguirme` / `!parar` — te sigue a vos (con separación para que no se amontonen).
- [x] `!bailar`, `!saltar`, `!saludar` — animaciones de emote.
- [x] `!color <n>` / `!ropa <n>` — cambio rápido de skin, para que se distingan entre ellos.
- [x] `!fila` — se pone en la fila para hablar (abajo).
- [x] Parser tolerante: acentos, mayúsculas, `/` además de `!`, y errores de tipeo comunes.

### Burbujas por proximidad
- [x] El comentario aparece como burbuja sobre el avatar.
- [x] **Cuanto más cerca de mí, más grande la burbuja y más tiempo dura.** Los que están lejos
      salen chiquitos. Esto convierte "acercarse a vos" en el objetivo natural de todos.
- [x] Filtro de groserías + truncado a ~60 caracteres.

### La fila para hablar
- [x] Marcas en el piso: una fila real hacia donde estoy parado.
- [x] El primero de la fila tiene su comentario **en grande, fijo en pantalla**, con su @ y su foto.
- [x] `!siguiente` (solo host) avanza la fila. Timer opcional de 30 s por persona.
- [x] Resuelve el problema número uno de todo live: el chat que pasa volando.

### Votación caminando
- [x] Comando de host: `!votar SI=plaza NO=parque` pinta dos zonas en el mapa.
- [x] La gente camina a la zona que elige (`!ir plaza`); el contador se actualiza en vivo.
- [x] A los 30 s se cierra y se muestra el resultado en grande.
- [x] Es visual, instantáneo, y no necesita absolutamente nada del espectador.

**Aceptación:** un live de 30 minutos donde la gente baila, hace la fila, me habla y vota,
y yo no toqué nada más que el micrófono y las teclas de movimiento.

> **Salí en vivo acá.** No sigas construyendo antes de hacer esto 3 o 4 veces con público real.
> Lo que pidan en esos lives define las fases 4 a 9 mejor que este documento.

---

## Fase 4 — Regalos y panel de host (4–5 días)

Los gifts no dan plata: dan **acceso a mí**. Esa es la moneda real del live.

- [ ] `config/gifts.json` — mapeo `giftId` → efecto, editable **sin redeploy, incluso en vivo**.
- [ ] Manejar **streaks**: para `giftType === 1`, ignorar los eventos con `repeatEnd === false`.
      Si no, un combo de 20 rosas dispara 20 veces el efecto.
- [ ] Efectos propuestos:
      - barato → corazones y tu nombre en pantalla
      - medio → **teletransporte al lado mío** por 60 s
      - caro → **guardaespaldas**: tu avatar me sigue y tiene un aura, 5 minutos
      - top → tu nombre en el cartel grande de la plaza hasta que alguien lo supere
- [ ] `follow` → desbloquea un color/skin exclusiva y un efecto de confeti.
- [ ] `share` → bonus visual una vez por live.
- [ ] Likes acumulados → meta comunitaria (ej. a los 50k, fuegos artificiales).
- [ ] **Panel de host** (página aparte, en el celular o segundo monitor):
      mutear, banear por `userId`, limpiar burbujas, disparar eventos, avanzar la fila,
      teletransportar a alguien, apagar el chat en pantalla de un toque.

**Aceptación:** mandar un gift desde otra cuenta produce un efecto visible en menos de 3 segundos,
y puedo apagar todo desde el panel sin tocar el teclado del juego.

---

## Fase 5 — Login web y control fino (4–6 días)

Recién acá. Es una **mejora** para los fieles, no el requisito de entrada.

Flujo **al revés** del clásico, para que el código no se pueda robar (ver ADR-010):
1. El viewer abre `tu-dominio.com` desde el celu → la web le muestra un código **solo a él**: `JOIN-7K2F`.
2. Lo escribe **en el chat del live**.
3. El ingest ve ese comentario con su `userId` real → vincula la sesión web a esa cuenta.
4. JWT en cookie httpOnly → ese navegador maneja ese avatar con joystick.

- [ ] Tabla `players`: `userId` (PK), `uniqueId`, `nickname`, skins, `createdAt`, `lastSeen`.
- [ ] Tabla `claim_codes`: `code`, `sessionId`, `userId`, `expiresAt`, `usedAt`. TTL 10 min
      (el video del live va 2–5 s atrasado y la gente tipea lento en el celu).
- [ ] Validación del JWT en `onAuth` de la room. Un solo cliente activo por `userId`.
- [ ] Rate limit por IP en la emisión de códigos.
- [ ] Cliente mobile-first: joystick virtual + botón de interactuar. Nada más.
- [ ] Predicción en el cliente + corrección del servidor (el servidor manda siempre).

**Aceptación:** desde un celular, sin instalar nada, en menos de 30 segundos paso de comentar a
mover mi personaje con el dedo.

---

## Fase 6 — La ciudad de verdad (1–2 semanas)

- [ ] Expandir de la plaza al barrio: ~100×100 tiles de 16 px.
- [ ] **3 lugares reconocibles de mi ciudad real** (la plaza, un edificio icónico, el club).
      No replicar la ciudad entera: con 3 alcanza para que la gente diga "¡eh, ese es el...!".
      Ver ADR-012.
- [ ] Capas de Tiled según la convención de `docs/ASSETS.md` (`collision` y `triggers` los
      parsea el **servidor**: el mapa es dato, no código).
- [ ] Colisión en el servidor (grid de tiles sólidos).
- [ ] Interiores: trigger `door` → cambio de zona (mapa chico aparte).
- [ ] Personalización por capas: cuerpo × ropa × pelo, persistida.

**Aceptación:** dos personas reales caminan por la calle, se cruzan, chocan contra las paredes
y entran a un edificio sin desincronizarse.

---

## Fase 7 — Vida y economía (1–2 semanas)

El "GTA básico". Va acá, no antes: es lo que hace que vuelvan **entre** lives.

- [ ] Stats persistidos: `dinero`, `energia`, `hambre`, `respeto`, `xp`.
- [ ] 3 trabajos con minijuegos de 20–40 s (ver `docs/GAME_DESIGN.md`).
- [ ] Tiendas: comida, ropa, casa.
- [ ] Anti-abuso: cooldown por trabajo, tope de ganancia por hora, todo validado server-side.
- [ ] Si vuelve mañana con el mismo `userId`, su progreso sigue ahí.

**Aceptación:** alguien nuevo llega a comprarse la casa en 30–40 min, y al día siguiente la tiene.

---

## Fase 8 — Autos y caos (4–6 días)

- [ ] Vehículos en el state, física simple (aceleración, giro, fricción).
- [ ] Entrar/salir, robar auto ajeno → sube `wanted`.
- [ ] Policías NPC que persiguen; al ser atrapado, multa y spawn en la comisaría.
- [ ] Tick de física a 20 Hz fijo, interpolación en el cliente.

**Aceptación:** alguien roba un auto, me escapa por la avenida y todo el live lo ve pasar.

---

## Fase 9 — Deploy y escala (4–5 días)

- [ ] VPS (2 vCPU / 2 GB alcanza para ~200 avatares activos), Caddy con HTTPS y WSS.
- [ ] **Dominio corto y fácil de dictar al aire** — la gente lo tipea de memoria desde el celu.
- [ ] Límite duro de avatares renderizados (los más cercanos a mí primero) para no fundir FPS.
- [ ] Logs y métrica: cuántos entran, cuánto duran, qué comandos usan, qué gifts convierten.
- [ ] Plan B: si el sign server se cae en pleno live, el mundo sigue andando con los que ya están
      (degradar, nunca crashear).

**Aceptación:** un live de 1 hora con público real, sin caídas y sin tocar la terminal.

---

## Fuera de alcance (por ahora)
Armas y tiroteos · misiones con guion · varias ciudades · trading entre jugadores · app nativa ·
chat libre entre jugadores dentro del juego (moderar eso es un problema serio: el chat vive en TikTok).

## Orden de ataque
0 → 1 → 2 → **3 → SALIR EN VIVO (varias veces)** → 4 → salir en vivo → 5 → 6 → 7 → 8 → 9.

El error más caro posible sería construir el login y la economía antes de comprobar en vivo que
la interacción por chat engancha. Todo lo demás es reversible; meses de trabajo, no.
