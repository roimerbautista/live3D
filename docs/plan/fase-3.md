# Fase 3 — Interacción por chat, sin login

> **Qué se busca:** que la gente del live deje de ser decorado y empiece a responderte.
> Hoy aparecen y vagan; al final de esta fase bailan cuando se lo pedís, hacen la fila para
> hablarte y votan caminando.

Todo pasa por el chat de TikTok. **Cero fricción**: funciona para el 100% de los espectadores al
instante, sin instalar ni loguear nada (ADR-013). El cliente web con joystick recién llega en la
Fase 5, y es una mejora, no la puerta de entrada.

Es la fase más grande del proyecto: 17 ítems. Y es la que decide si la idea engancha o no.

---

## 1. Decisiones a tomar antes de escribir código

### 1.1 ¿Desde dónde da órdenes el host?

`!siguiente` (avanzar la fila) y `!votar` no los puede ejecutar cualquiera. Tres opciones:

| Opción | A favor | En contra |
|---|---|---|
| **Comentarios del propio streamer** | todo por chat, coherente con el resto | hay que saber su `userId` de TikTok |
| Teclas en la vista del host | inmediato, sin latencia | `CLAUDE.md` prohíbe input en la vista del host más allá de moverse |
| Panel de host aparte | lo correcto a futuro | es Fase 4, no existe todavía |

**Elegida: comentarios del propio streamer**, con teclas como respaldo.

El streamer comenta en su propio live; el ingest ve ese comentario con su `userId` real y lo
reconoce como host. Hace falta una variable nueva:

```
HOST_TIKTOK_USER_ID=       # el user.id de TikTok del streamer
```

Como el `userId` no es algo que uno sepa de memoria, hay que darle una forma de averiguarlo:
`npm run tiktok:whoami -- @usuario` lo imprime.

**Respaldo:** teclas `N` (siguiente) y `V` (votar) en la vista del host, porque el delay del
video hace incómodo comentarse a uno mismo. Se marcan como temporales hasta la Fase 4.

### 1.2 ¿Cuántas burbujas de chat se dibujan a la vez?

Con 250 personas comentando no se pueden mostrar todas: sería ilegible y fundiría los FPS.

**Regla: solo las N más cercanas al host** (arrancar con N = 12), y las burbujas duran más
cuanto más cerca estén. Eso implementa el principio de diseño sin explicarle nada a nadie:
**acercarse al host es lo que hace que te lean**.

- a menos de 120 px → burbuja grande, 8 s
- de 120 a 320 px → mediana, 5 s
- más de 320 px → chica, 3 s
- fuera de cámara → no se dibuja

### 1.3 ¿Dónde vive el parser de comandos?

En `packages/shared/src/commands.ts`, **no en el servidor**. Motivo: así se puede testear sin
levantar nada, y es código crítico — si `/Bailá` no hace nada, perdiste a esa persona y no
vuelve a intentar.

### 1.4 ¿El estado de la fila y la votación va al state sincronizado?

Sí. Los dos se dibujan en pantalla y tienen que estar en el `WorldState`, no en memoria suelta
del servidor, para que el cliente los pueda renderizar sin mensajes aparte.

---

## 2. Cambios en el modelo

### Estado nuevo (`packages/shared/src/schemas/`)

```ts
class PlayerState {          // campos que se agregan
  @type("uint8")  emote      // 0 ninguno · 1 bailar · 2 saltar · 3 saludar
  @type("number") emoteUntil // epoch ms en que termina
  @type("int16")  queuePos   // -1 = no está en la fila
  @type("string") voteZone   // "" | "a" | "b"
}

class QueueState extends Schema {
  @type(["string"]) order        // avatarIds en orden de llegada
  @type("string")   speakingId   // quién tiene la palabra
  @type("string")   speakingText // su comentario, para mostrarlo en grande
  @type("number")   speakingUntil
}

class VoteState extends Schema {
  @type("boolean") active
  @type("string")  question
  @type("string")  labelA      // ej. "SI"
  @type("string")  labelB
  @type("string")  placeA      // id de PLACES
  @type("string")  placeB
  @type("uint16")  countA
  @type("uint16")  countB
  @type("number")  endsAt
}

class WorldState {
  @type(QueueState) queue
  @type(VoteState)  vote
}
```

`behavior` ya existe y se empieza a usar de verdad: `GOTO` (yendo a un lugar) y `FOLLOW_HOST`.

### Mensajes del servidor al cliente

```ts
broadcast("bubble", { avatarId, text, size: "s" | "m" | "l", ms })
```

Las burbujas van por mensaje, no por estado: son efímeras y no tiene sentido que ocupen lugar
en el state sincronizado de cada avatar.

### Archivos nuevos

```
packages/shared/src/commands.ts          parser + tabla de alias  (con tests)
packages/shared/src/moderation.ts        filtro de palabras + truncado
packages/server/src/rooms/queue.ts       lógica de la fila
packages/server/src/rooms/voting.ts      lógica de la votación
packages/client/src/ui/Bubble.ts         burbuja de chat
packages/client/src/ui/QueuePanel.ts     el comentario grande del que habla
packages/client/src/ui/VotePanel.ts      contador de la votación
```

---

## 3. Pasos

### Paso 1 — El parser (medio día)

Tabla de alias, no `if` sueltos: hay que poder agregar sinónimos sin tocar lógica.

```ts
parseCommand("/Bailá")          // → { cmd: "bailar" }
parseCommand("!ir  La Plaza")   // → { cmd: "ir", arg: "plaza" }
parseCommand("!SEGUIME")        // → { cmd: "seguirme" }
parseCommand("hola a todos")    // → null
```

Normalizar antes de parsear: trim, minúsculas, sacar acentos, aceptar `!` y `/`.
Sinónimos que hay que soportar desde el día uno, porque es lo que la gente escribe de verdad:
`seguirme`/`seguime`/`sigueme`, `bailar`/`baila`/`baile`, `ir`/`anda`/`ve`.

Para `!ir <lugar>`: matching tolerante contra los `PLACES` — "plasa", "la fuente", "fuente"
y "fuenteee" tienen que caer todos en el mismo lugar.

**Aceptación:** una suite de tests con las 30 formas más probables de escribir cada comando,
todas verdes. Este paso es 100 % testeable sin levantar el servidor.

### Paso 2 — Comandos de movimiento y emotes (1 día)

- `!ir <lugar>` → `behavior = GOTO`, target del lugar, y al llegar vuelve a `WANDER`.
- `!seguirme` / `!parar` → `behavior = FOLLOW_HOST`. La separación que ya existe evita que se
  apilen encima tuyo; hay que verificar que funcione con 50 siguiéndote a la vez.
- `!bailar`, `!saltar`, `!saludar` → `emote` + `emoteUntil`, animado en el cliente.
- `!color <n>` → cambia el `tint`. Para los que no tienen foto, es su única forma de distinguirse.

**Aceptación:** escribo `!seguirme` en el chat del live y mi avatar empieza a seguir al host,
sin encimarse con los otros que también lo están siguiendo.

### Paso 3 — Burbujas por proximidad (1 día)

- El comentario que **no** es comando se convierte en burbuja.
- Tamaño y duración según la distancia al host (regla de 1.2).
- Tope de burbujas visibles simultáneas; si entran más, se descarta la más lejana.
- Pool de objetos reutilizados: crear y destruir texto en Phaser por cada comentario, con un
  live activo, genera basura suficiente como para que se note.

**Aceptación:** con el live real y gente comentando, las burbujas se leen y no tapan la pantalla.

### Paso 4 — Moderación (medio día)

**No es opcional y va antes de la fila**, porque a partir del paso 3 ya hay texto de terceros en
tu transmisión y sos responsable de lo que sale al aire.

- Filtro de palabras (lista configurable en `config/palabras.json`, editable sin redeploy).
- Truncado a 60 caracteres.
- Lista de baneados por `userId`, no por @handle (el handle se cambia).
- Un interruptor para apagar **todas** las burbujas de golpe.

**Aceptación:** una palabra de la lista no aparece en pantalla, y el interruptor limpia todo
en menos de un segundo.

### Paso 5 — La fila para hablar (1–2 días)

Es la mecánica que resuelve el problema número uno de todo live: el chat que pasa volando y
nadie siente que lo leíste.

- `!fila` te agrega al final. Repetirlo no te duplica ni te adelanta.
- Marcas en el piso: una fila real que va hacia donde está parado el host.
- El primero tiene su comentario **en grande y fijo en pantalla**, con su @ y su foto.
- `!siguiente` (solo host) avanza. Timer opcional de 30 s.
- **Si alguien de la fila desaparece** (se va del live, despawn por inactividad), la fila se
  tiene que cerrar sola sin dejar un hueco ni trabarse.

**Aceptación:** cinco personas hacen `!fila`, se ordenan visiblemente, avanzo con `!siguiente`
y el de adelante siempre coincide con el comentario grande.

### Paso 6 — Votación caminando (1 día)

- `!votar ¿pregunta? SI=plaza NO=parque` (solo host) pinta dos zonas del mapa.
- La gente camina a la que elige con `!ir <lugar>`; el contador sube en vivo contando quién está
  parado adentro de cada zona.
- A los 30 s se cierra y muestra el resultado en grande.

**Aceptación:** lanzo una votación, la gente se mueve, los números coinciden con lo que se ve
en pantalla, y cierra sola.

---

## 4. Riesgos

| Riesgo | Qué mirar / qué hacer |
|---|---|
| **Nadie usa los comandos** | Hay que enseñarlos en pantalla: un cartel fijo con los 3 principales. Si igual no los usan, el problema es el diseño, no el código — y es justo lo que hay que descubrir en vivo. |
| El parser es muy estricto | Loguear **todos** los comentarios que empiezan con `!` o `/` y no matchearon. Esa lista es oro: es la gente que intentó jugar y no pudo. |
| Las burbujas tapan todo | Bajar el tope de 12. Hacerlo configurable por `.env` para ajustarlo en vivo. |
| 50 personas siguiendo al host | Ya hay separación, pero no está probada con esa carga. Probar con el simulador antes del live. |
| Contenido feo al aire | Paso 4 antes que el 5, sin excepción. |
| El delay del video confunde | La gente escribe `!bailar` y lo ve 4 s después. No se puede arreglar; sí se puede hacer que el efecto dure lo suficiente para que lo alcancen a ver. |

---

## 5. Fuera de alcance (es de otra fase)

- Gifts y sus efectos → **Fase 4**
- Panel de host web → **Fase 4** (en esta fase alcanzan las teclas y los comandos por chat)
- Login y joystick → **Fase 5**
- Que la fila o los votos sobrevivan a un reinicio del servidor → no hace falta, son efímeros

---

## 6. Al terminar: salir en vivo

El plan lo dice en mayúsculas y vale la pena repetirlo: **hacer 3 o 4 lives reales antes de
seguir construyendo.**

Qué medir en esos lives:
- ¿Cuánta gente usa comandos? ¿Cuáles?
- ¿Qué escribieron con `!` que el parser no entendió?
- ¿La fila se llena o la ignoran?
- ¿Se quedan más tiempo que en un live normal?

Esas respuestas definen las fases 4 a 9 mejor que cualquier documento escrito de antemano.
