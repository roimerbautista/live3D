import Phaser from "phaser";
import { PLACES, type VoteState } from "@live3d/shared";

export class VotePanel {
  private scene: Phaser.Scene;
  private container: Phaser.GameObjects.Container;

  private bg: Phaser.GameObjects.Graphics;
  private questionText: Phaser.GameObjects.Text;
  private labelAText: Phaser.GameObjects.Text;
  private labelBText: Phaser.GameObjects.Text;
  private barGraphics: Phaser.GameObjects.Graphics;
  private timerText: Phaser.GameObjects.Text;
  private winnerText: Phaser.GameObjects.Text;

  private zoneGraphics: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.zoneGraphics = scene.add.graphics().setDepth(-4);

    // Banner de votación centrado en la parte superior
    this.bg = scene.add.graphics();
    this.barGraphics = scene.add.graphics();

    this.questionText = scene.add.text(0, -22, "🗳️ VOTACIÓN", {
      fontSize: "13px",
      color: "#f8fafc",
      fontFamily: "sans-serif",
      fontStyle: "bold",
    }).setOrigin(0.5, 0.5);

    this.labelAText = scene.add.text(-140, 4, "", {
      fontSize: "12px",
      color: "#38bdf8",
      fontFamily: "sans-serif",
      fontStyle: "bold",
    }).setOrigin(0, 0.5);

    this.labelBText = scene.add.text(140, 4, "", {
      fontSize: "12px",
      color: "#f87171",
      fontFamily: "sans-serif",
      fontStyle: "bold",
    }).setOrigin(1, 0.5);

    this.timerText = scene.add.text(0, 22, "", {
      fontSize: "11px",
      color: "#facc15",
      fontFamily: "monospace",
    }).setOrigin(0.5, 0.5);

    this.winnerText = scene.add.text(0, 4, "", {
      fontSize: "14px",
      color: "#4ade80",
      fontFamily: "sans-serif",
      fontStyle: "bold",
    }).setOrigin(0.5, 0.5).setVisible(false);

    this.container = scene.add
      .container(scene.scale.width / 2, 45, [
        this.bg,
        this.barGraphics,
        this.questionText,
        this.labelAText,
        this.labelBText,
        this.timerText,
        this.winnerText,
      ])
      .setScrollFactor(0)
      .setDepth(1600)
      .setVisible(false);


  }

  /** Lo posiciona WorldScene.layoutUI(), que compensa el zoom de la camara. */
  get root(): Phaser.GameObjects.Container {
    return this.container;
  }

  update(vote: VoteState): void {
    if (!vote.active && !vote.winner) {
      this.container.setVisible(false);
      this.zoneGraphics.clear();
      return;
    }

    this.container.setVisible(true);

    const boxWidth = 320;
    const boxHeight = 68;

    this.bg.clear();
    this.bg.fillStyle(0x0f172a, 0.92);
    this.bg.lineStyle(2, 0x6366f1, 0.9);
    this.bg.fillRoundedRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight, 10);
    this.bg.strokeRoundedRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight, 10);

    const now = Date.now();
    const remainingSec = Math.max(0, Math.ceil((vote.endsAt - now) / 1000));

    this.questionText.setText(`🗳️ ${vote.question}`);

    if (vote.active) {
      this.winnerText.setVisible(false);
      this.labelAText.setVisible(true);
      this.labelBText.setVisible(true);
      this.barGraphics.setVisible(true);

      const placeAName = PLACES.find((p) => p.id === vote.placeA)?.label || vote.placeA;
      const placeBName = PLACES.find((p) => p.id === vote.placeB)?.label || vote.placeB;

      this.labelAText.setText(`${vote.labelA}: ${vote.countA} (${placeAName})`);
      this.labelBText.setText(`${vote.labelB}: ${vote.countB} (${placeBName})`);
      this.timerText.setText(`⏱ Quedan ${remainingSec}s — ¡camina a tu opción!`);

      // Barra de porcentaje
      const total = vote.countA + vote.countB;
      const ratioA = total > 0 ? vote.countA / total : 0.5;

      const barWidth = 280;
      const barHeight = 8;
      const barY = 4;
      const startX = -barWidth / 2;

      this.barGraphics.clear();
      // Opción A (Azul)
      this.barGraphics.fillStyle(0x38bdf8, 1);
      this.barGraphics.fillRoundedRect(startX, barY, barWidth * ratioA, barHeight, 4);

      // Opción B (Rojo)
      this.barGraphics.fillStyle(0xf87171, 1);
      this.barGraphics.fillRoundedRect(startX + barWidth * ratioA, barY, barWidth * (1 - ratioA), barHeight, 4);

      this.drawVotingZones(vote.placeA, vote.placeB, vote.labelA, vote.labelB);
    } else if (vote.winner) {
      this.labelAText.setVisible(false);
      this.labelBText.setVisible(false);
      this.barGraphics.setVisible(false);
      this.winnerText.setVisible(true);

      let winMsg = "¡EMPATE!";
      if (vote.winner === "a") winMsg = `🏆 ¡GANÓ ${vote.labelA}! (${vote.countA} votos)`;
      else if (vote.winner === "b") winMsg = `🏆 ¡GANÓ ${vote.labelB}! (${vote.countB} votos)`;

      this.winnerText.setText(winMsg);
      this.timerText.setText("Votación finalizada");
      this.zoneGraphics.clear();
    }
  }

  private drawVotingZones(placeAId: string, placeBId: string, labelA: string, labelB: string): void {
    this.zoneGraphics.clear();
    const locA = PLACES.find((p) => p.id === placeAId);
    const locB = PLACES.find((p) => p.id === placeBId);

    const pulse = 0.5 + Math.sin(this.scene.time.now / 200) * 0.2;

    if (locA) {
      this.zoneGraphics.fillStyle(0x38bdf8, 0.18 * pulse);
      this.zoneGraphics.fillCircle(locA.x, locA.y, locA.radius);
      this.zoneGraphics.lineStyle(3, 0x38bdf8, 0.8 * pulse);
      this.zoneGraphics.strokeCircle(locA.x, locA.y, locA.radius);
    }

    if (locB) {
      this.zoneGraphics.fillStyle(0xf87171, 0.18 * pulse);
      this.zoneGraphics.fillCircle(locB.x, locB.y, locB.radius);
      this.zoneGraphics.lineStyle(3, 0xf87171, 0.8 * pulse);
      this.zoneGraphics.strokeCircle(locB.x, locB.y, locB.radius);
    }
  }
}
