# Notas de integración con TikTok LIVE

Fuente: `tiktok-live-connector` (zerodytrash), **v2.4.4** — última verificada el 2026-09-13.
Repo: https://github.com/zerodytrash/TikTok-Live-Connector

## Qué es y qué no es

Es una librería **no oficial** que se conecta al servicio interno *Webcast* de TikTok.
No requiere login, credenciales ni registro de app **para leer** un live público.
La propia doc del proyecto avisa que **no es una API lista para producción**: si TikTok cambia
algo, se rompe. Hay que asumirlo y diseñar con tolerancia a fallos (de ahí el simulador).

## API v2 (la v1 usaba `WebcastPushConnection`, ya no)

```ts
import { TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';

const conn = new TikTokLiveConnection('usuario_sin_arroba', {
  processInitialData: true,       // procesa el batch inicial al conectar
  fetchRoomInfoOnConnect: true,
  enableExtendedGiftInfo: true,   // necesario para saber el costo en monedas del gift
  signApiKey: process.env.TIKTOK_SIGN_API_KEY, // opcional
});

await conn.connect();

conn.on(WebcastEvent.CHAT,   d => {/* d.user.uniqueId, d.comment */});
conn.on(WebcastEvent.GIFT,   d => {/* d.giftId, d.repeatCount, d.repeatEnd */});
conn.on(WebcastEvent.MEMBER, d => {/* alguien entró al live */});
conn.on(WebcastEvent.LIKE,   d => {/* d.likeCount, d.totalLikeCount */});
conn.on(WebcastEvent.FOLLOW, d => {});
conn.on(WebcastEvent.SHARE,  d => {});
conn.on(WebcastEvent.ROOM_USER, d => {/* d.viewerCount */});
conn.on(WebcastEvent.STREAM_END, () => {/* el live terminó */});
```

Opciones útiles del constructor: `signApiKey`, `session`, `authenticateWs`, `processInitialData`,
`fetchRoomInfoOnConnect`, `enableExtendedGiftInfo`, `clientPresets`, `webClientOptions`,
`wsClientOptions`.

### Campos del usuario

```ts
user: { uniqueId: string; userId: string; nickname: string; displayId?: string }
```

**Usar `userId` como clave primaria.** El `uniqueId` (el @handle) lo puede cambiar la persona
y perderías su progreso. Guardá los dos y actualizá el `uniqueId` cuando cambie.

## Gifts: el problema de los streaks

Los gifts baratos son "combinables": TikTok emite un evento por cada repetición.

```ts
conn.on(WebcastEvent.GIFT, d => {
  const esCombinable = d.giftDetails?.giftType === 1;
  if (esCombinable && !d.repeatEnd) return;   // streak en curso: ignorar
  const cantidad = d.repeatCount ?? 1;
  const monedas  = (d.extendedGiftInfo?.cost ?? 0) * cantidad;
  // recién acá se acredita
});
```

Si no se filtra, un combo de 20 rosas otorga 20 veces la recompensa completa.

## Sign server (Euler Stream) — la dependencia oculta

Conectar requiere un token de WebSocket **firmado**, que provee Euler Stream.
- Tier **Community: gratis**, ~2.500 requests/día y ~25 websockets en la nube.
- Una API key sube esos límites (`signApiKey` o `SignConfig.apiKey`).
- Solo hace falta autenticación real si querés **enviar** mensajes al chat (no es el caso acá).
- La v2 permite desacoplarse de Euler cambiando rutas vía `RouteConfig`.

Implicancia práctica: **cada reconexión consume cuota**. Un loop de reconexión sin backoff
te quema el tier gratis en minutos. Backoff exponencial obligatorio, con tope de 60 s.

Pricing y límites: https://www.eulerstream.com/pricing

## El delay del video

El live llega al espectador con **2–5 s de atraso** (más si tiene mala red). Consecuencias:
- Nada que dependa de reacción rápida mirando el stream funciona.
- El código de login mostrado en el overlay debe durar **al menos 5 minutos**, no 30 segundos.
- Un "gift → efecto" tarda en verse: está bien, es efecto de show, no de gameplay.

## Login de espectadores: por qué NO OAuth (al inicio)

TikTok **Login Kit** (OAuth 2.0) existe y da `open_id`, avatar y display name con el scope
`user.info.basic`. Problemas para este caso:

1. Requiere registrar app y pasar revisión — días o semanas, y puede ser rechazada.
2. El `open_id` es **scoped a tu app**: no coincide con el `userId` que devuelve el live.
   Habría que hacer matching por display name, que es frágil y falsificable.
3. Suma fricción justo en el momento en que querés conversión inmediata.

Por eso el login propio (Fase 5) va **al revés** del flujo clásico (ADR-010):

1. El viewer abre la web → el servidor le muestra un código **solo en su pantalla**: `JOIN-7K2F`.
2. El viewer escribe ese código **en el chat del live**.
3. El ingest recibe ese comentario — que viene firmado por TikTok con su `userId` real — y vincula
   la sesión web a esa cuenta. JWT en cookie httpOnly.

La clave es que el código **nunca se muestra en pantalla**. Si se mostrara en el overlay (la idea
original, ADR-003), cualquier espectador podría leerlo y quedarse con el avatar ajeno.

TTL de 10 minutos, no 30 segundos: el video va atrasado y la gente tipea lento en el celular.

Login Kit queda como fase opcional muy posterior, para "entrar sin estar en el live".

**Y sobre todo: esto es de la Fase 5.** La interacción principal son los comandos de chat, que no
necesitan login ninguno (ADR-013).

Docs: https://developers.tiktok.com/doc/login-kit-overview/

## Testeo sin estar en vivo

El ingest falso (`TIKTOK_SOURCE=fake`) es **obligatorio**, no un lujo: sin él no se puede
programar salvo mientras hay un live activo. Debe emitir el mismo tipo `LiveEvent` con usuarios
random, ritmo configurable, y un modo "tormenta" para probar carga (500 eventos/s).
