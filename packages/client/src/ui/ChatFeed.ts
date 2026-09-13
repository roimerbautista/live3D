import Phaser from "phaser";
import type { BubbleMessage } from "@live3d/shared";

/**
 * Chat global, como el de cualquier juego online, pero alimentado por el live.
 *
 * Los globitos sobre la cabeza duran 5 segundos y solo se ven los 12 más cercanos:
 * si mirabas para otro lado, ese comentario se perdió. Este panel deja el historial
 * a la vista y evita tener que leer el chat en el celular mientras jugás y hablás.
 */
const MAX_LINES = 9;
const LINE_HEIGHT = 19;
const PANEL_WIDTH = 330;

interface ChatLine {
  who: Phaser.GameObjects.Text;
  what: Phaser.GameObjects.Text;
}

export class ChatFeed {
  private container: Phaser.GameObjects.Container;
  private bg: Phaser.GameObjects.Graphics;
  private lines: ChatLine[] = [];
  private visible = true;

  constructor(private scene: Phaser.Scene) {
    this.bg = scene.add.graphics();
    this.container = scene.add
      .container(0, 0, [this.bg])
      .setScrollFactor(0)
      .setDepth(900);

    this.paintBackground();
  }

  /** Alto del panel. Lo usa WorldScene para apilarlo arriba de la ayuda de comandos. */
  get height(): number {
    return MAX_LINES * LINE_HEIGHT + 16;
  }

  /** Lo posiciona WorldScene.layoutUI(), que compensa el zoom de la camara. */
  get root(): Phaser.GameObjects.Container {
    return this.container;
  }

  private paintBackground(): void {
    const height = this.height;
    this.bg.clear();
    this.bg.fillStyle(0x000000, 0.42);
    this.bg.fillRoundedRect(0, 0, PANEL_WIDTH, height, 8);
  }

  add(msg: BubbleMessage): void {
    const index = this.lines.length;

    const who = this.scene.add.text(10, 0, `${msg.nickname}:`, {
      fontSize: "12px",
      fontFamily: "sans-serif",
      color: "#8fd8ff",
      fontStyle: "bold",
    });

    const what = this.scene.add.text(0, 0, msg.text, {
      fontSize: "12px",
      fontFamily: "sans-serif",
      color: "#ffffff",
      wordWrap: { width: PANEL_WIDTH - 24 },
    });

    this.container.add([who, what]);
    this.lines.push({ who, what });

    // Se descartan los más viejos: el panel es una ventana, no un historial completo.
    while (this.lines.length > MAX_LINES) {
      const old = this.lines.shift();
      old?.who.destroy();
      old?.what.destroy();
    }

    this.reflow();
    void index;
  }

  /** Reposiciona las líneas para que la más nueva quede abajo. */
  private reflow(): void {
    this.lines.forEach((line, i) => {
      const y = 8 + i * LINE_HEIGHT;
      line.who.setPosition(10, y);
      line.what.setPosition(10 + line.who.width + 5, y);
      // Las viejas se apagan un poco: la vista va sola a lo más reciente.
      const alpha = 0.45 + (0.55 * (i + 1)) / this.lines.length;
      line.who.setAlpha(alpha);
      line.what.setAlpha(alpha);
    });
  }

  clear(): void {
    for (const line of this.lines) {
      line.who.destroy();
      line.what.destroy();
    }
    this.lines = [];
  }

  toggle(): void {
    this.visible = !this.visible;
    this.container.setVisible(this.visible);
  }
}
