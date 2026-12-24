/** Base game rules as data. Expansions add to these tables. See docs/RULES.md. */
import type { Card, HarborType, Resource, Resources, Terrain } from './types.ts';

export const PRODUCES: Record<Terrain, Resource | null> = {
  forest: 'timber', claypit: 'clay', pasture: 'wool', field: 'grain', mountain: 'ore', wasteland: null,
};

export type Buildable = 'trail' | 'settlement' | 'city' | 'card';
export const COSTS: Record<Buildable, Partial<Resources>> = {
  trail: { timber: 1, clay: 1 },
  settlement: { timber: 1, clay: 1, wool: 1, grain: 1 },
  city: { grain: 2, ore: 3 },
  card: { wool: 1, grain: 1, ore: 1 },
};

export const PIECES = { trail: 15, settlement: 5, city: 4 };
export const BANK_PER_RESOURCE = 19;
export const DECK: Record<Card, number> = { guard: 14, landmark: 5, trailblazing: 2, windfall: 2, corner: 2 };

export const MIN_LONGEST_TRAIL = 5;
export const MIN_STRONGEST_GUARD = 3;
export const AWARD_POINTS = 2;
export const HAND_LIMIT = 7;
/** Trade offers one player can have open at a time (R7.6). */
export const MAX_OFFERS = 4;
export const VICTORY_TARGET = 10;

export interface Scenario {
  radius: number;
  terrain: Record<Terrain, number>;
  tokens: number[];
  harbors: HarborType[];
}

export const BASE_SCENARIO: Scenario = {
  radius: 2,
  terrain: { forest: 4, pasture: 4, field: 4, claypit: 3, mountain: 3, wasteland: 1 },
  tokens: [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12],
  harbors: ['any', 'any', 'any', 'any', 'timber', 'clay', 'wool', 'grain', 'ore'],
};
