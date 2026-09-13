import Phaser from "phaser";
import { Client, Room, getStateCallbacks } from "@colyseus/sdk";
import type { MoveIntent, PlayerState, WorldState } from "@live3d/shared";

interface PlayerVisual {
  container: Phaser.GameObjects.Container;
  rect: Phaser.GameObjects.Rectangle;
  text: Phaser.GameObjects.Text;
}

export class WorldScene extends Phaser.Scene {
  private client!: Client;
  private room?: Room<WorldState>;
  private playerVisuals: Map<string, PlayerVisual> = new Map();
  private cursors!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    up?: Phaser.Input.Keyboard.Key;
    left?: Phaser.Input.Keyboard.Key;
    down?: Phaser.Input.Keyboard.Key;
    right?: Phaser.Input.Keyboard.Key;
  };
  private statusText!: Phaser.GameObjects.Text;
  private lastIntent: MoveIntent = { x: 0, y: 0 };

  constructor() {
    super("WorldScene");
  }

  create() {
    const { width, height } = this.scale;

    // Background grid
    const bgGraphics = this.add.graphics();
    bgGraphics.fillStyle(0x1e1e2f, 1);
    bgGraphics.fillRect(0, 0, width, height);

    bgGraphics.lineStyle(1, 0x2e2e44, 0.5);
    const gridSize = 32;
    for (let x = 0; x < width; x += gridSize) {
      bgGraphics.moveTo(x, 0);
      bgGraphics.lineTo(x, height);
    }
    for (let y = 0; y < height; y += gridSize) {
      bgGraphics.moveTo(0, y);
      bgGraphics.lineTo(width, y);
    }
    bgGraphics.strokePath();

    this.statusText = this.add.text(10, height - 30, "Conectando al servidor...", {
      fontSize: "14px",
      color: "#ffff00",
      fontFamily: "monospace",
    });

    if (this.input.keyboard) {
      this.cursors = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        up: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
        left: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
        down: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN),
        right: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      };
    }

    this.connectServer();
  }

  private async connectServer() {
    const serverUrl = import.meta.env.VITE_SERVER_URL || "ws://localhost:2567";
    this.client = new Client(serverUrl);

    try {
      this.room = await this.client.joinOrCreate<WorldState>("world");
      this.statusText.setText(`Conectado al servidor (${this.room.roomId})`);
      this.statusText.setColor("#00ff66");

      // El proxy se aplica al estado RAÍZ y se navega la propiedad:
      // `$(state).players.onAdd(...)`. Aplicarlo directo a la colección
      // (`$(state.players).onAdd`) no tira error pero NUNCA dispara.
      const $ = getStateCallbacks(this.room);

      $(this.room.state).players.onAdd((player: PlayerState, sessionId: string) => {
        const isMe = sessionId === this.room?.sessionId;
        const color = isMe ? 0x00d26a : 0x3b82f6;

        const rect = this.add.rectangle(0, 0, 32, 32, color);
        rect.setStrokeStyle(2, 0xffffff, 0.8);

        const nickname = player.nickname || (isMe ? "Yo (WASD)" : `Player_${sessionId.slice(0, 4)}`);
        const text = this.add.text(0, -26, nickname, {
          fontSize: "12px",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }).setOrigin(0.5, 0.5);

        const container = this.add.container(player.x, player.y, [rect, text]);

        this.playerVisuals.set(sessionId, { container, rect, text });

        $(player).onChange(() => {
          container.setPosition(player.x, player.y);
          if (player.nickname) {
            text.setText(player.nickname);
          }
        });
      });

      $(this.room.state).players.onRemove((_player: PlayerState, sessionId: string) => {
        const visual = this.playerVisuals.get(sessionId);
        if (visual) {
          visual.container.destroy();
          this.playerVisuals.delete(sessionId);
        }
      });
    } catch (err) {
      console.error("Error al conectar con Colyseus:", err);
      this.statusText.setText("Error al conectar con el servidor Colyseus");
      this.statusText.setColor("#ff4444");
    }
  }

  update() {
    if (!this.room || !this.cursors) return;

    let dirX = 0;
    let dirY = 0;

    if (this.cursors.A.isDown || this.cursors.left?.isDown) dirX -= 1;
    if (this.cursors.D.isDown || this.cursors.right?.isDown) dirX += 1;
    if (this.cursors.W.isDown || this.cursors.up?.isDown) dirY -= 1;
    if (this.cursors.S.isDown || this.cursors.down?.isDown) dirY += 1;

    // El servidor guarda la última intención y la aplica en su propio tick, así que
    // hay que avisarle también cuando se sueltan las teclas (si no, sigue caminando solo).
    // Y solo cuando cambia: mandar 60 mensajes por segundo por cliente no escala.
    if (dirX === this.lastIntent.x && dirY === this.lastIntent.y) return;

    this.lastIntent = { x: dirX, y: dirY };
    this.room.send("move", this.lastIntent);
  }
}
