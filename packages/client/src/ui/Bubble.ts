import Phaser from "phaser";
import type { BubbleMessage } from "@live3d/shared";

interface ActiveBubble {
  container: Phaser.GameObjects.Container;
  avatarId: string;
  expiresAt: number;
  size: "s" | "m" | "l";
}

const MAX_VISIBLE_BUBBLES = 12;

export class BubbleManager {
  private scene: Phaser.Scene;
  private bubbles = new Map<string, ActiveBubble>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
  }

  /**
   * Muestra o actualiza una burbuja de chat sobre un avatar.
   */
  showBubble(msg: BubbleMessage, getAvatarPos: (avatarId: string) => { x: number; y: number } | undefined): void {
    const pos = getAvatarPos(msg.avatarId);
    if (!pos) return;

    // Si este avatar ya tenía una burbuja, la removemos primero
    this.removeBubble(msg.avatarId);

    // Si alcanzamos el tope de 12 burbujas visibles, descartamos la que expire más pronto
    if (this.bubbles.size >= MAX_VISIBLE_BUBBLES) {
      let oldestId: string | null = null;
      let minExpires = Infinity;
      for (const [id, b] of this.bubbles) {
        if (b.expiresAt < minExpires) {
          minExpires = b.expiresAt;
          oldestId = id;
        }
      }
      if (oldestId) this.removeBubble(oldestId);
    }

    const container = this.createBubbleContainer(msg, pos.x, pos.y);
    this.bubbles.set(msg.avatarId, {
      container,
      avatarId: msg.avatarId,
      expiresAt: Date.now() + msg.ms,
      size: msg.size,
    });
  }

  private createBubbleContainer(msg: BubbleMessage, x: number, y: number): Phaser.GameObjects.Container {
    const isLarge = msg.size === "l";
    const isSmall = msg.size === "s";

    const fontSize = isLarge ? 14 : isSmall ? 10 : 12;
    const maxWrap = isLarge ? 200 : isSmall ? 130 : 160;
    const paddingX = isLarge ? 12 : isSmall ? 7 : 9;
    const paddingY = isLarge ? 8 : isSmall ? 5 : 6;

    const textObj = this.scene.add.text(0, 0, msg.text, {
      fontSize: `${fontSize}px`,
      color: "#ffffff",
      fontFamily: "sans-serif",
      fontStyle: isLarge ? "bold" : "normal",
      wordWrap: { width: maxWrap, useAdvancedWrap: true },
      align: "center",
    }).setOrigin(0.5, 0.5);

    const bounds = textObj.getBounds();
    const bgWidth = Math.max(bounds.width + paddingX * 2, 40);
    const bgHeight = bounds.height + paddingY * 2;

    const bg = this.scene.add.graphics();
    const bgColor = isLarge ? 0x111827 : 0x1f2937;
    const borderColor = isLarge ? 0x60a5fa : 0x374151;

    // Fondo redondeado de la burbuja
    bg.fillStyle(bgColor, 0.92);
    bg.lineStyle(isLarge ? 2 : 1.5, borderColor, 1);
    bg.fillRoundedRect(-bgWidth / 2, -bgHeight / 2, bgWidth, bgHeight, 8);
    bg.strokeRoundedRect(-bgWidth / 2, -bgHeight / 2, bgWidth, bgHeight, 8);

    // Pequeña colita hacia abajo apuntando a la cabeza del avatar
    bg.beginPath();
    bg.moveTo(-5, bgHeight / 2);
    bg.lineTo(0, bgHeight / 2 + 6);
    bg.lineTo(5, bgHeight / 2);
    bg.closePath();
    bg.fillStyle(bgColor, 0.92);
    bg.fillPath();

    const offsetY = isLarge ? 48 : isSmall ? 36 : 42;
    const container = this.scene.add.container(x, y - offsetY, [bg, textObj]);
    container.setDepth(y + 2000); // Siempre por encima de los avatares

    // Animación de aparición (pop suave)
    container.setScale(0.6);
    container.setAlpha(0);
    this.scene.tweens.add({
      targets: container,
      scale: 1,
      alpha: 1,
      duration: 180,
      ease: "Back.easeOut",
    });

    return container;
  }

  update(getAvatarPos: (avatarId: string) => { x: number; y: number } | undefined): void {
    const now = Date.now();

    for (const [avatarId, bubble] of this.bubbles) {
      if (now >= bubble.expiresAt) {
        this.fadeOutAndDestroy(avatarId, bubble);
        continue;
      }

      const pos = getAvatarPos(avatarId);
      if (!pos) {
        this.removeBubble(avatarId);
        continue;
      }

      const offsetY = bubble.size === "l" ? 48 : bubble.size === "s" ? 36 : 42;
      bubble.container.setPosition(pos.x, pos.y - offsetY);
      bubble.container.setDepth(pos.y + 2000);
    }
  }

  private fadeOutAndDestroy(avatarId: string, bubble: ActiveBubble): void {
    this.bubbles.delete(avatarId);
    this.scene.tweens.add({
      targets: bubble.container,
      alpha: 0,
      scale: 0.8,
      duration: 250,
      ease: "Power2",
      onComplete: () => {
        bubble.container.destroy();
      },
    });
  }

  removeBubble(avatarId: string): void {
    const bubble = this.bubbles.get(avatarId);
    if (bubble) {
      this.bubbles.delete(avatarId);
      bubble.container.destroy();
    }
  }

  clearAll(): void {
    for (const [avatarId, bubble] of this.bubbles) {
      this.bubbles.delete(avatarId);
      bubble.container.destroy();
    }
  }
}
