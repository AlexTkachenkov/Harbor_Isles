export const RESOURCES = ['timber', 'clay', 'wool', 'grain', 'ore'] as const;
export type Resource = (typeof RESOURCES)[number];
export type Resources = Record<Resource, number>;
export type Terrain = 'forest' | 'claypit' | 'pasture' | 'field' | 'mountain' | 'wasteland';
export type Card = 'guard' | 'trailblazing' | 'windfall' | 'corner' | 'landmark';
export type BuildingType = 'settlement' | 'city';
export type HarborType = Resource | 'any';
export type PlayerId = number;

export interface Hex {
  id: number; q: number; r: number; x: number; y: number;
  terrain: Terrain; number: number | null;
  vertices: number[]; edges: number[];
}
export interface Vertex { id: number; x: number; y: number; hexes: number[]; edges: number[]; adjacent: number[] }
export interface Edge { id: number; a: number; b: number; hexes: number[] }
export interface Harbor { type: HarborType; edge: number }
export interface Board { hexes: Hex[]; vertices: Vertex[]; edges: Edge[]; harbors: Harbor[] }

export interface PlayerState {
  resources: Resources;
  cards: Card[];      // playable (and landmarks)
  newCards: Card[];   // bought this turn
  guardsPlayed: number;
  supply: { trail: number; settlement: number; city: number };
  /** Only set on redacted views, where resources and cards are blanked. */
  handCount?: number;
  cardCount?: number;
}

export type Phase =
  | 'setupSettlement' | 'setupTrail' | 'preRoll' | 'discard' | 'moveRaider'
  | 'steal' | 'trailBuilding' | 'main' | 'gameOver';

export interface TradeTerms { give: Partial<Resources>; want: Partial<Resources> } // from the turn player's side
export type TradeResponse = 'accept' | 'decline' | TradeTerms;
export interface TradeOffer extends TradeTerms { responses: Record<number, TradeResponse> }
/** `id` tells the open offers apart and is never used twice in a game. */
export interface OpenOffer extends TradeOffer { id: number }

export interface GameState {
  version: 1;
  config: { players: number; victoryTarget: number };
  board: Board;
  raider: number;
  buildings: ({ player: PlayerId; type: BuildingType } | null)[]; // by vertex id
  trails: (PlayerId | null)[]; // by edge id
  players: PlayerState[];
  bank: Resources;
  deck: Card[];
  turn: {
    player: PlayerId; number: number; phase: Phase;
    dice: [number, number] | null; cardPlayed: boolean;
  };
  startPlayer: PlayerId;
  setupStep: number;
  setupVertex: number | null;
  returnPhase: 'preRoll' | 'main';
  freeTrails: number;
  discards: Record<number, number>;
  victims: PlayerId[];
  /** Read it with openOffers(): games saved before several offers could be open don't have it. */
  trades: OpenOffer[];
  nextOffer: number;
  /** The one open offer, only in those older games. */
  trade?: TradeOffer | null;
  awards: { longestTrail: PlayerId | null; strongestGuard: PlayerId | null };
  rng: [number, number, number, number];
  winner: PlayerId | null;
}

export type Action = { player: PlayerId } & (
  | { type: 'rollDice' }
  | { type: 'placeSettlement'; vertex: number }
  | { type: 'placeTrail'; edge: number }
  | { type: 'upgradeToCity'; vertex: number }
  | { type: 'buyCard' }
  | { type: 'playGuard' }
  | { type: 'playTrailblazing' }
  | { type: 'playWindfall'; resources: Resource[] }
  | { type: 'playCorner'; resource: Resource }
  | { type: 'discard'; resources: Partial<Resources> }
  | { type: 'moveRaider'; hex: number }
  | { type: 'steal'; victim: PlayerId }
  | { type: 'bankTrade'; give: Resource; receive: Resource }
  | { type: 'offerTrade'; give: Partial<Resources>; want: Partial<Resources> }
  | { type: 'respondTrade'; offer?: number; response: TradeResponse } // offer may be left out while only one is open
  | { type: 'confirmTrade'; offer?: number; partner: PlayerId }
  | { type: 'cancelTrade'; offer?: number }
  | { type: 'endTurn' }
);

export type GameEvent =
  | { type: 'diceRolled'; player: PlayerId; dice: [number, number] }
  | { type: 'produced'; gains: { player: PlayerId; hex: number; resource: Resource; amount: number }[] }
  | { type: 'shortage'; resource: Resource }
  | { type: 'setupResources'; player: PlayerId; gains: { hex: number; resource: Resource }[] }
  | { type: 'discardRequired'; players: PlayerId[] }
  | { type: 'discarded'; player: PlayerId; count: number }
  | { type: 'raiderMoved'; player: PlayerId; from: number; to: number }
  | { type: 'stole'; player: PlayerId; victim: PlayerId; resource: Resource | null }
  | { type: 'trailBuilt'; player: PlayerId; edge: number; free: boolean }
  | { type: 'settlementBuilt'; player: PlayerId; vertex: number }
  | { type: 'cityBuilt'; player: PlayerId; vertex: number }
  | { type: 'cardBought'; player: PlayerId; card: Card | null }
  | { type: 'cardPlayed'; player: PlayerId; card: Card }
  | { type: 'windfallTaken'; player: PlayerId; resources: Resource[] }
  | { type: 'cornerTaken'; player: PlayerId; resource: Resource; taken: { from: PlayerId; amount: number }[] }
  | { type: 'bankTraded'; player: PlayerId; give: Resource; ratio: number; receive: Resource }
  | { type: 'tradeOffered'; player: PlayerId; give: Partial<Resources>; want: Partial<Resources> }
  | { type: 'tradeResponded'; player: PlayerId; response: 'accept' | 'decline' | 'counter' }
  | { type: 'tradeCompleted'; player: PlayerId; partner: PlayerId; give: Partial<Resources>; want: Partial<Resources> }
  | { type: 'tradeCancelled'; player: PlayerId }
  | { type: 'longestTrailChanged'; player: PlayerId | null; previous: PlayerId | null; length: number }
  | { type: 'strongestGuardChanged'; player: PlayerId; previous: PlayerId | null }
  | { type: 'turnStarted'; player: PlayerId }
  | { type: 'gameWon'; player: PlayerId; points: number };

export type ApplyResult =
  | { ok: true; state: GameState; events: GameEvent[] }
  | { ok: false; error: string };
