# Arquitectura

## Vista general

```
        TikTok LIVE (chat, gifts, likes, follows)
                    │
                    │  websocket firmado (sign server)
                    ▼
        ┌───────────────────────────┐
        │  Ingest  (tiktok-live-    │   normaliza a LiveEvent
        │  connector 2.4 | fake)    │
        └────────────┬──────────────┘
                     │ EventEmitter interno
                     ▼
        ┌───────────────────────────────────────────┐
        │  SERVIDOR (Node 24)                       │
        │  ┌─────────────┐   ┌──────────────────┐   │
        │  │ Express     │   │ Colyseus         │   │
        │  │ /auth/claim │   │ WorldRoom        │   │
        │  │ /overlay    │   │  - state (Schema)│   │
        │  └──────┬──────┘   │  - tick 20 Hz    │   │
        │         │          │  - onMessage     │   │
        │         │          └────────┬─────────┘   │
        │         └───── SQLite ──────┘             │
        └───────────┬──────────────────┬────────────┘
              │ WSS          │ WSS            │ WSS
              ▼              ▼                ▼
   ┌────────────────────┐ ┌──────────────┐ ┌────────────────────┐
   │ VISTA DEL HOST     │ │ PANEL DE HOST│ │ Cliente JUGADOR    │
   │ cámara sigue al    │ │ moderar,     │ │ celular, joystick  │
   │ host · WASD/mando  │ │ fila, eventos│ │ (opcional, Fase 5) │
   │ → OBS Window Cap.  │ │ (celu/2º mon)│ │ Phaser 4           │
   └────────────────────┘ └──────────────┘ └────────────────────┘
```

## Por qué el host está adentro del mundo

El objetivo del proyecto es "mi ciudad, y la gente interactúa **conmigo**". Así que el streamer
entra como un jugador más con `isHost = true` (autenticado con `HOST_TOKEN` del `.env`) y la
cámara de la vista transmitida lo sigue.

Consecuencia práctica muy útil: **el mundo solo tiene que estar bueno donde está el host.** Una
plaza de 40×40 tiles alcanza para los primeros lives; la ciudad completa llega recién en la Fase 6.

## Por qué hay tres vistas y no una

El video de TikTok LIVE llega al espectador con **2–5 segundos de atraso**. Si el juego se
"jugara" mirando el stream, todo input llegaría tarde y sería injugable.

- La **vista del host** es espectáculo: la ven todos, la toca solo el host, y solo para moverse.
- El **panel de host** existe porque con las manos en WASD y hablando al aire no se puede moderar.
- El **cliente jugador** es control fino en tiempo real, en el dispositivo de cada uno.

Los **comandos de chat** son el control primario justamente porque toleran el delay: "andá a la
plaza" sigue teniendo sentido 4 segundos después. Un joystick, no.

Las tres son la misma build de Phaser/Vite con distinta escena de arranque (query param).

## Autoridad

El servidor decide **todo** lo que importa: posición final, colisiones, dinero, resultado de
trabajos, `wanted`, propiedad de vehículos. El cliente manda **intenciones**:

```ts
// cliente → servidor
{ type: "move",     dir: { x: -1, y: 0 } }
{ type: "interact" }
{ type: "job:input", jobId: "obra", value: 0.82 }
```

El cliente hace *client-side prediction* del movimiento propio e interpola a los demás.
Si el servidor corrige la posición más de N px, el cliente hace snap suave.

## Estado sincronizado (borrador del schema)

```ts
class PlayerState extends Schema {
  @type("string") userId!: string;      // id estable de TikTok (clave real)
  @type("string") uniqueId!: string;    // @handle, puede cambiar
  @type("string") nickname!: string;
  @type("number") x = 0;
  @type("number") y = 0;
  @type("uint8")  dir = 0;              // 0..3
  @type("uint8")  anim = 0;             // idle/walk/drive
  @type("string") zone = "plaza";
  @type("boolean") isHost = false;      // el streamer
  @type("boolean") controlled = false;  // false = vaga solo / obedece comandos de chat
  @type("uint8")  behavior = 0;         // 0 wander · 1 goto · 2 follow-host · 3 en fila
  @type("uint8")  emote = 0;            // baile/saludo en curso
  @type("uint16") skinBody = 0;
  @type("uint16") skinOutfit = 0;
  @type("uint16") skinHair = 0;
  @type("uint32") money = 0;
  @type("uint8")  energy = 100;
  @type("uint8")  hunger = 100;
  @type("uint8")  wanted = 0;
}

class WorldState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type({ map: VehicleState }) vehicles = new MapSchema<VehicleState>();
  @type("uint32") totalLikes = 0;
  @type("string") activeEvent = "";      // ej. "money_rain"
}
```

Nota de rendimiento: `PlayerState` se envía a todos. Lo que no se ve (inventario, historial)
va por mensajes directos al dueño, no en el state.

## Persistencia

SQLite, una sola tabla por concepto, acceso por repositorios (`repos/players.ts`, etc.).

```
players(userId PK, uniqueId, nickname, money, energy, hunger, respect, xp,
        skinBody, skinOutfit, skinHair, hasHouse, createdAt, lastSeen)
claim_codes(code PK, userId, expiresAt, usedAt)
vehicles(id PK, ownerUserId, kind, x, y, zone)
job_log(id PK, userId, jobId, amount, ts)   -- para anti-abuso y métricas
```

Escritura: no en cada tick. Se marca el jugador como *dirty* y se flushea cada 10 s y al salir.

## Bucle del servidor

```
cada 50 ms (20 Hz):
  1. aplicar intenciones recibidas desde el último tick
  2. mover jugadores controlados (validando colisión)
  3. mover NPCs (wander)
  4. física de vehículos
  5. IA de policía
  6. decaimiento de stats (cada N ticks, no cada tick)
Colyseus se encarga de enviar el delta del state.
```

## Flujo de un evento de TikTok

```
gift recibido
  → ingest normaliza (dedupe de streaks)
  → WorldRoom.handleLiveEvent()
      ├─ si el userId no existe → crear PlayerState
      ├─ aplicar efecto según config/gifts.json (teleport al host, guardaespaldas, cartel…)
      └─ broadcast("fx", { kind: "gift", userId, giftName })
  → la vista del host dibuja el efecto; el panel lo loguea
```

```
comentario recibido
  → ingest normaliza
  → WorldRoom.handleLiveEvent()
      ├─ upsert del PlayerState por userId (spawn si es nuevo)
      ├─ parseCommand(texto)
      │     ├─ es comando → cambia behavior/emote/target del avatar
      │     └─ no es comando → burbuja de chat
      └─ el tamaño y la duración de la burbuja dependen de la distancia al host
```

## Parser de comandos

Es código crítico: si `/Bailar` no hace nada, perdiste a esa persona y no vuelve a intentar.
Normalizar antes de parsear: trim, minúsculas, sacar acentos, aceptar `!` y `/`, tolerar los
errores de tipeo más comunes. Vive en `shared/` para poder testearlo sin levantar nada.

```ts
parseCommand("/Bailá")        // → { cmd: "bailar" }
parseCommand("!ir  La Plaza") // → { cmd: "ir", arg: "plaza" }
parseCommand("hola a todos")  // → null  (es chat normal)
```

Los destinos de `!ir` salen de los objetos `kind: "place"` de la capa `triggers` del mapa: los
lugares son **dato del mapa**, no una lista hardcodeada.

## Seguridad

- JWT en cookie httpOnly, `SameSite=Lax`, validado en `onAuth` de la room.
- Nunca confiar en el `userId` que manda el cliente: sale del JWT.
- Rate limit en `/auth/claim` y en los mensajes de la room (máx ~30 msg/s por cliente).
- Sanitizar nickname y comentario antes de renderizar (son texto de terceros).
- Secretos solo en `.env`, nunca en el bundle del cliente (Vite expone todo lo que sea `VITE_*`).
