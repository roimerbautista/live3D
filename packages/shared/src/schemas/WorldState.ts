import { Schema, MapSchema, type } from "@colyseus/schema";
import { PlayerState } from "./PlayerState.js";
import { QueueState } from "./QueueState.js";
import { VoteState } from "./VoteState.js";

export class WorldState extends Schema {
  @type({ map: PlayerState }) players = new MapSchema<PlayerState>();
  @type(QueueState) queue = new QueueState();
  @type(VoteState) vote = new VoteState();
  @type("uint32") totalLikes: number = 0;
  @type("string") activeEvent: string = "";
}
