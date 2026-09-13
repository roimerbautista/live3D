import Phaser from "phaser";
import { WorldScene } from "./scenes/WorldScene.js";

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  parent: "game-container",
  backgroundColor: "#1e1e2f",
  scene: [WorldScene],
};

new Phaser.Game(config);
