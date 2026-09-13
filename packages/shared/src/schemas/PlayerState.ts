import { Schema, type } from "@colyseus/schema";

export class PlayerState extends Schema {
  @type("string") userId: string = "";
  @type("string") uniqueId: string = "";
  @type("string") nickname: string = "";
  @type("number") x: number = 400;
  @type("number") y: number = 300;
  @type("uint8") dir: number = 0;
  @type("uint8") anim: number = 0;
  @type("string") zone: string = "plaza";
  @type("boolean") isHost: boolean = false;
  @type("boolean") controlled: boolean = true;
  @type("uint8") behavior: number = 0;
  @type("uint8") emote: number = 0;
  @type("uint16") skinBody: number = 0;
  @type("uint16") skinOutfit: number = 0;
  @type("uint16") skinHair: number = 0;
  @type("uint32") money: number = 0;
  @type("uint8") energy: number = 100;
  @type("uint8") hunger: number = 100;
  @type("uint8") wanted: number = 0;
}
