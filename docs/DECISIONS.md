# Decisiones de arquitectura (ADR)

Formato: contexto → decisión → consecuencias. Si una decisión se revierte, no se borra:
se agrega una nueva que la reemplaza.

---

## ADR-001 — 2D top-down, no 3D
**Contexto:** la carpeta se llama `live3D`, pero el objetivo es un mundo estilo GTA "básico en diseño".
**Decisión:** 2D top-down con pixel art. El 3D multiplicaría el costo de arte, de física y de
rendimiento en celulares de gama baja, que es el dispositivo de la mayoría del público de TikTok.
**Consecuencias:** assets gratis abundantes, colisión trivial (grid de tiles), corre en cualquier
celular. El nombre de la carpeta queda como histórico.

---

## ADR-002 — Colyseus como servidor autoritativo (en vez de Socket.IO pelado)
**Contexto:** hace falta sincronizar cientos de entidades móviles a muchos clientes.
**Decisión:** Colyseus 0.18 (`@colyseus/schema` 5.x).
**Alternativas:** Socket.IO + estado propio (más control, mucho más código y bugs de sync);
Geckos/WebRTC (UDP, innecesario para un top-down de 20 Hz).
**Consecuencias:** delta encoding binario y matchmaking gratis; a cambio, hay que aceptar su
modelo de `Schema` decorado y sus breaking changes entre minors.

---

## ADR-003 — ~~Login por código mostrado en el overlay~~ (REEMPLAZADA por ADR-010)
**Contexto:** hay que probar que quien abre la web es el dueño de la cuenta que comenta.
**Decisión original:** `!jugar` en el chat → código de 6 caracteres mostrado **junto a su avatar
en el overlay** → lo tipea en la web → JWT.
**Por qué se descartó:** el código queda visible en pantalla para todos los espectadores del live.
Cualquiera puede leerlo y usarlo antes que el dueño, y quedarse con su avatar. Ver ADR-010.
**Lo que sí sobrevive:** descartar TikTok Login Kit (OAuth). Requiere registro y revisión de app,
y su `open_id` está scopeado a la app, así que **no matchea** con el `userId` que entrega el live;
habría que adivinar por display name. Ver `docs/TIKTOK.md`.

---

## ADR-004 — `userId` de TikTok como clave primaria, no `uniqueId`
**Contexto:** el `uniqueId` es el @handle y la persona lo puede cambiar.
**Decisión:** PK = `userId`; `uniqueId` se guarda y se actualiza en cada evento.
**Consecuencias:** el progreso sobrevive a cambios de nombre. Todo log y comando de admin debe
resolver @handle → `userId` antes de actuar.

---

## ADR-005 — Vista transmitida y cliente jugador separados
**Contexto:** el video del live llega con 2–5 s de atraso.
**Decisión:** lo que se transmite es solo render; el control fino pasa en el dispositivo de cada
persona, conectado en tiempo real.
**Actualización (ADR-011):** la vista transmitida dejó de ser un Browser Source transparente y
pasó a ser **la ventana del juego del host**, capturada con Window Capture en OBS.
**Consecuencias:** ninguna mecánica puede depender de que el espectador reaccione mirando el
stream. Los comandos de chat (ADR-013) toleran bien el delay; un joystick no.

---

## ADR-006 — SQLite antes que Postgres
**Contexto:** un solo proceso, un solo streamer, miles de jugadores como mucho.
**Decisión:** `better-sqlite3` (síncrono, rapidísimo para este volumen) detrás de repositorios.
**Consecuencias:** cero infra que operar y backup = copiar un archivo. Migrar a Postgres es
cambiar la capa de repos, por eso el acceso a DB nunca se escribe inline en la lógica de juego.

---

## ADR-007 — Phaser 4, no Phaser 3
**Contexto:** proyecto nuevo en 2026.
**Decisión:** Phaser 4.x (renderer nuevo basado en nodos, estable desde abril de 2026).
**Consecuencias:** mejor rendimiento; a cambio, **la mayoría de los tutoriales de internet son
de Phaser 3** y usan pipelines que ya no existen. Ante una duda, ir a la doc oficial de v4.

---

## ADR-008 — Simulador de eventos obligatorio desde la Fase 1
**Contexto:** `tiktok-live-connector` solo funciona con un live activo, y cada conexión consume
cuota del sign server gratuito.
**Decisión:** interfaz `LiveEventSource` con dos implementaciones: `live` y `fake`.
**Consecuencias:** se puede desarrollar y testear carga a cualquier hora, sin quemar cuota y sin
depender de que TikTok no haya cambiado nada ese día.

---

## ADR-009 — Assets CC0 (Kenney) como default
**Contexto:** LPC es más completo para personalización pero es CC-BY-SA (share-alike).
**Decisión:** arrancar 100 % CC0. LPC solo si la personalización por capas lo exige, y
documentando créditos.
**Consecuencias:** cero fricción legal al inicio. Ver `docs/ASSETS.md`.

---

## ADR-010 — El código de login va al revés: de la web al chat
**Contexto:** ADR-003 mostraba el código en pantalla. Cualquier espectador podía leerlo y robar
el avatar ajeno.
**Decisión:** invertir el flujo.
1. El viewer abre la web → el servidor le muestra un código **solo en su pantalla** (`JOIN-7K2F`).
2. El viewer escribe ese código **en el chat del live**.
3. El ingest ve el comentario, que viene firmado por TikTok con su `userId` real, y vincula la
   sesión web a esa cuenta.
**Consecuencias:** el código nunca es público, así que no hay nada que robar. Además desaparece
la necesidad de dibujar códigos en la vista transmitida. TTL de 10 minutos: el video va atrasado
y la gente tipea lento en el celular.

---

## ADR-011 — El host es un personaje del mundo y la cámara lo sigue
**Contexto:** el objetivo es "mi ciudad, y la gente interactúa conmigo", no "cada uno hace su vida".
**Decisión:** el streamer entra como un jugador más con `isHost = true` (token en `.env`), se mueve
con WASD/mando, y **la cámara de la vista transmitida lo sigue**.
**Consecuencias:**
- El mundo solo tiene que estar bueno donde está el host → una plaza linda alcanza para empezar,
  no hace falta una ciudad entera (por eso la Fase 6 va tan tarde).
- Se puede capturar con Window Capture en OBS en vez de un Browser Source transparente: más simple
  y más performante.
- Aparece el concepto de **proximidad al host** como recurso escaso, que es lo que hace valiosos
  a los gifts (ADR-014).
- Hay que poder jugar mientras se habla: controles simples, y un **panel de host aparte** (celular
  o segundo monitor) para todo lo que no sea moverse.

---

## ADR-012 — Ciudad real "sugerida", no replicada
**Contexto:** que sea *mi* ciudad es la identidad del proyecto, pero replicarla entera es meses de arte.
**Decisión:** barrio genérico con **3 lugares reconocibles** (la plaza, un edificio icónico, el club).
**Consecuencias:** se consigue el 90% del efecto "¡eh, ese es el...!" con el 5% del trabajo.
Pendiente de definir: cuáles son esos 3 lugares.

---

## ADR-013 — Los comandos de chat son el control primario, el login es opcional
**Contexto:** en el plan original el login web era la puerta de entrada al juego.
**Decisión:** la interacción principal se hace **por comandos en el chat de TikTok**
(`!ir`, `!seguirme`, `!bailar`, `!fila`, `!votar`). El cliente web con joystick llega en la Fase 5
como mejora para los fieles.
**Motivos:** fricción cero (funciona para el 100% de los espectadores al instante), tolera el
delay del video, no depende de aprobaciones ni de infraestructura extra, y permite validar en vivo
si la idea engancha **antes** de construir auth, DB y cliente mobile.
**Consecuencias:** el parser de comandos es código crítico y tiene que ser tolerante (acentos,
mayúsculas, `/`, errores de tipeo). El movimiento por comando es "ir a un punto nombrado", no
control continuo: el mapa necesita **lugares con nombre** desde la Fase 3.

---

## ADR-014 — Los regalos compran acceso al host, no dinero del juego
**Contexto:** el reflejo fácil es mapear gift → plata in-game.
**Decisión:** los gifts otorgan **proximidad y visibilidad respecto del host**: teletransporte al
lado mío, guardaespaldas por 5 minutos, nombre en el cartel de la plaza.
**Motivos:** en un live centrado en el streamer, lo escaso es la atención del streamer, no la plata
virtual. Además la economía (Fase 7) llega mucho después que los gifts (Fase 4), así que al
principio la plata no compraría nada.
**Consecuencias:** `config/gifts.json` se edita sin redeploy, incluso en vivo, para rebalancear
sobre la marcha.
