/** Colours shared by the board art and the page. Change the look here. */
import type { Resource, Terrain } from '../../engine/src/index.ts';

export const PLAYER_COLORS = ['#d1495b', '#2e78c2', '#ee8f2f', '#8456b0'];
export const TERRAIN_COLORS: Record<Terrain, [string, string]> = {
  forest: ['#4f8a4c', '#3c7040'],
  pasture: ['#a8d46f', '#8cc05a'],
  field: ['#f2cf5b', '#dcb23f'],
  claypit: ['#d98a5b', '#bd6f45'],
  mountain: ['#a7adb8', '#878d9a'],
  wasteland: ['#e4d3a6', '#d0bb88'],
};
export const RESOURCE_ICONS: Record<Resource, { icon: string; color: string }> = {
  timber: { icon: '🪵', color: '#3c7040' },
  clay: { icon: '🧱', color: '#bd6f45' },
  wool: { icon: '🐑', color: '#8cc05a' },
  grain: { icon: '🌾', color: '#dcb23f' },
  ore: { icon: '🪨', color: '#878d9a' },
};
