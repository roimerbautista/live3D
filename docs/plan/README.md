# docs/plan — planes detallados por fase

`docs/PLAN.md` es el mapa completo del proyecto: las 10 fases, en una carilla, con sus criterios
de aceptación. Sirve para saber dónde estamos parados.

Esta carpeta es otra cosa: **un documento por fase, escrito justo antes de empezarla**, con el
detalle que no tiene sentido decidir con meses de anticipación — qué archivos se tocan, qué
mensajes se agregan al protocolo, qué se puede romper, en qué orden conviene atacarlo.

Se escribe recién cuando la fase anterior está cerrada, porque lo que se aprende construyendo
cambia lo que conviene hacer después.

| Fase | Plan | Estado |
|---|---|---|
| 0 — Cimientos | — | ✅ cerrada |
| 1 — Ingest de TikTok | — | ✅ cerrada |
| 2 — Mi ciudad y yo adentro | — | ✅ cerrada |
| 3 — Interacción por chat | [`fase-3.md`](fase-3.md) | ▶ próxima |

## Qué lleva cada plan

1. **Qué se busca** — la frase que justifica la fase.
2. **Decisiones** — lo que hay que resolver antes de escribir código, con la opción elegida.
3. **Cambios en el modelo** — estado, protocolo, archivos nuevos.
4. **Pasos** — en orden, cada uno con su criterio de aceptación.
5. **Riesgos** — lo que puede salir mal y qué mirar primero si sale.
6. **Fuera de alcance** — lo que se parece pero es de otra fase.
