export interface MoveIntent {
  x: number;
  y: number;
}

export type LiveEventType = "chat" | "join" | "like" | "follow" | "share" | "gift";

export interface LiveEvent<T = unknown> {
  type: LiveEventType;
  userId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl: string;
  payload: T;
  ts: number;
}
