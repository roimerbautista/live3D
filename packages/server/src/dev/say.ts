/**
 * `npm run say -- "!bailar"`
 *
 * Escribe un comentario en el mundo como si lo hubiera mandado alguien del live.
 * Sirve para probar cualquier comando sin depender de que haya un live prendido y
 * sin esperar a que el simulador lo mande por casualidad.
 *
 *   npm run say -- "hola a todos"          un comentario normal (sale como globito)
 *   npm run say -- "!bailar"               un comando de espectador
 *   npm run say -- "!fila" --nombre Pedro  con nombre propio, para armar una fila
 *   npm run say -- "!siguiente" --host     como si lo hubieras escrito vos
 */
const args = process.argv.slice(2);

const esHost = args.includes("--host");
const nombreIndex = args.indexOf("--nombre");
const nickname = nombreIndex !== -1 ? args[nombreIndex + 1] : undefined;

// El `nombreIndex !== -1` no es opcional: sin él, cuando no se pasa --nombre el
// índice es -1, y `-1 + 1 = 0` descarta el primer argumento, que es el comentario.
const comment = args.find(
  (a, i) => !a.startsWith("--") && !(nombreIndex !== -1 && i === nombreIndex + 1)
);

if (!comment) {
  console.error('Uso: npm run say -- "!bailar" [--nombre Pedro] [--host]');
  process.exit(1);
}

const port = process.env.PORT || 2567;

try {
  const res = await fetch(`http://localhost:${port}/dev/say`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ comment, nickname, host: esHost }),
  });

  if (!res.ok) {
    console.error(`Error ${res.status}: ${await res.text()}`);
    process.exit(1);
  }

  console.log(`✅ ${nickname ?? (esHost ? "Vos (host)" : "Prueba")}: ${comment}`);
} catch {
  console.error(`❌ No hay servidor escuchando en el puerto ${port}. ¿Está corriendo npm run dev?`);
  process.exit(1);
}
