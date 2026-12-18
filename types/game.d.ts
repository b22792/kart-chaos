export type RaceMode = "gp" | "balloon" | "ufo" | "trial";
export type ItemType = "missile" | "banana" | "shield" | "mushroom" | "cloud" | "paint" | "magnet" | "boost";
export type SurfaceType = "asphalt" | "ice" | "honey" | "boost-highway";

export interface KartProfile {
  coins: number;
  bestScore: number;
  bestDistance: number;
  unlockedMaps: number;
  selectedMap: number;
  cupPoints: number;
  stickers: string[];
  garage: { driver: number; body: number; wheels: number; trail: number; owned: string[] };
  upgrades: { engine: number; drift: number; luck: number; armor: number };
}

export interface LeaderboardEntry {
  name: string;
  score: number;
  distance: number;
  map?: string;
  createdAt: string;
}

export interface GameTrack {
  name: string;
  goal: number;
  desc: string;
}
