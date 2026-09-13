import Phaser from "phaser";
import type { QueueState } from "@live3d/shared";

export class QueuePanel {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;

  private bg: Phaser.GameObjects.Graphics;
  private headerText: Phaser.GameObjects.Text;
  private speakerNameText: Phaser.GameObjects.Text;
  private speakerQuoteText: Phaser.GameObjects.Text;
  private timerText: Phaser.GameObjects.Text;
  private queueCountText: Phaser.GameObjects.Text;

  private floorMarkersGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.floorMarkersGraphics = scene.add.graphics().setDepth(-4);

    // Panel fijo en pantalla (esquina superior derecha)
    this.bg = scene.add.graphics();
    this.headerText = scene.add.text(0, -32, "🎤 TIENE LA PALABRA", {
      fontSize: "11px",
      color: "#fbbf24",
      fontFamily: "monospace",
      fontStyle: "bold",
    }).setOrigin(0.5, 0.5);

    this.speakerNameText = scene.add.text(0, -14, "", {
      fontSize: "13px",
      color: "#ffffff",
      fontFamily: "sans-serif",
      fontStyle: "bold",
    }).setOrigin(0.5, 0.5);

    this.speakerQuoteText = scene.add.text(0, 8, "", {
      fontSize: "13px",
      color: "#93c5fd",
      fontFamily: "sans-serif",
      wordWrap: { width: 240, useAdvancedWrap: true },
      align: "center",
    }).setOrigin(0.5, 0.5);

    this.timerText = scene.add.text(0, 32, "", {
      fontSize: "11px",
      color: "#34d399",
      fontFamily: "monospace",
    }).setOrigin(0.5, 0.5);

    this.queueCountText = scene.add.text(0, 48, "", {
      fontSize: "11px",
      color: "#9ca3af",
      fontFamily: "monospace",
    }).setOrigin(0.5, 0.5);

    this.container = scene.add
      .container(scene.scale.width - 150, 80, [
        this.bg,
        this.headerText,
        this.speakerNameText,
        this.speakerQuoteText,
        this.timerText,
        this.queueCountText,
      ])
      .setScrollFactor(0)
      .setDepth(1500)
      .setVisible(false);


  }

  /** Lo posiciona WorldScene.layoutUI(), que compensa el zoom de la camara. */
  get root(): Phaser.GameObjects.Container {
    return this.container;
  }

  update(queue: QueueState, hostPos?: { x: number; y: number; dir: number }): void {
    const hasSpeaker = !!queue.speakingId;
    const count = queue.order.length;

    if (!hasSpeaker && count === 0) {
      this.container.setVisible(false);
      this.floorMarkersGraphics.clear();
      return;
    }

    this.container.setVisible(true);

    const now = Date.now();
    const remainingSec = Math.max(0, Math.ceil((queue.speakingUntil - now) / 1000));

    const name = queue.speakingNickname || queue.speakingUniqueId || "Participante";
    const quote = queue.speakingText ? `"${queue.speakingText}"` : "Esperando su comentario…";

    this.speakerNameText.setText(name);
    this.speakerQuoteText.setText(quote);
    this.timerText.setText(`⏱ ${remainingSec}s`);
    this.queueCountText.setText(`👥 ${count} en la fila (!fila)`);

    // Redibujar fondo de acuerdo al contenido
    const bounds = this.speakerQuoteText.getBounds();
    const boxWidth = 270;
    const boxHeight = Math.max(bounds.height + 90, 115);

    this.bg.clear();
    this.bg.fillStyle(0x0f172a, 0.92);
    this.bg.lineStyle(2, 0xfbbf24, 0.9);
    this.bg.fillRoundedRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight, 10);
    this.bg.strokeRoundedRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight, 10);

    // Ajustar posiciones internas relativas
    this.headerText.setPosition(0, -boxHeight / 2 + 14);
    this.speakerNameText.setPosition(0, -boxHeight / 2 + 32);
    this.speakerQuoteText.setPosition(0, -boxHeight / 2 + 52 + bounds.height / 2);
    this.timerText.setPosition(0, boxHeight / 2 - 26);
    this.queueCountText.setPosition(0, boxHeight / 2 - 12);

    // Dibujar marcas en el suelo para la fila
    this.drawFloorMarkers(count, hostPos);
  }

  private drawFloorMarkers(count: number, hostPos?: { x: number; y: number; dir: number }): void {
    this.floorMarkersGraphics.clear();
    if (!hostPos || count === 0) return;

    const g = this.floorMarkersGraphics;
    const maxMarkers = Math.min(count, 8);

    for (let i = 0; i < maxMarkers; i++) {
      const dist = 56 + i * 32;
      let slotX = hostPos.x;
      let slotY = hostPos.y;

      switch (hostPos.dir) {
        case 0: // abajo
          slotY += dist;
          break;
        case 1: // izquierda
          slotX -= dist;
          break;
        case 2: // derecha
          slotX += dist;
          break;
        case 3: // arriba
        default:
          slotY -= dist;
          break;
      }

      // Marcador en el piso
      g.fillStyle(i === 0 ? 0xfbbf24 : 0x38bdf8, 0.25);
      g.fillCircle(slotX, slotY, 14);
      g.lineStyle(1.5, i === 0 ? 0xfbbf24 : 0x38bdf8, 0.6);
      g.strokeCircle(slotX, slotY, 14);
    }
  }
}
