import Phaser from "phaser";
import { WorldScene } from "./scenes/WorldScene.js";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  // La vista se adapta a la ventana: en OBS se captura la ventana entera.
  scale: {
    mode: Phaser.Scale.RESIZE,
    parent: "game-container",
    width: "100%",
    height: "100%",
  },
  backgroundColor: "#1b2b1f",
  pixelArt: true,
  scene: [WorldScene],
};

new Phaser.Game(config);
