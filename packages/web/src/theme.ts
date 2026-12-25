/** Colours shared by the board art and the page. Change the look here. */
import type { Resource, Terrain } from '../../engine/src/index.ts';

export const COLOR_CHOICES: readonly string[] = ['#d1495b', '#2e78c2', '#ee8f2f', '#8456b0'];
/** The colour of each seat in the game on screen. */
export const PLAYER_COLORS: string[] = [...COLOR_CHOICES];
export const isColor = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) < COLOR_CHOICES.length;
/** The colours the players of an online game picked in the lobby, by seat. Without any, the usual order. */
export function setSeatColors(colors: readonly number[] = []) {
  const picked = colors.map((c) => COLOR_CHOICES[c]!);
  PLAYER_COLORS.splice(0, PLAYER_COLORS.length, ...picked, ...COLOR_CHOICES.filter((c) => !picked.includes(c)));
}
/** Give seat 0 the chosen colour; the other seats take the rest in their usual order. */
export function setFirstColor(choice = 0) {
  const first = COLOR_CHOICES[choice] ?? COLOR_CHOICES[0]!;
  PLAYER_COLORS.splice(0, PLAYER_COLORS.length, first, ...COLOR_CHOICES.filter((c) => c !== first));
}
export const TERRAIN_COLORS: Record<Terrain, [string, string]> = {
  forest: ['#4f8a4c', '#3c7040'],
  pasture: ['#a8d46f', '#8cc05a'],
  field: ['#f2cf5b', '#dcb23f'],
  claypit: ['#d98a5b', '#bd6f45'],
  mountain: ['#a7adb8', '#878d9a'],
  wasteland: ['#e4d3a6', '#d0bb88'],
};
export const RESOURCE_COLORS: Record<Resource, string> = {
  timber: '#3c7040', clay: '#bd6f45', wool: '#8cc05a', grain: '#dcb23f', ore: '#878d9a',
};
