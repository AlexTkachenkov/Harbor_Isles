/** The land tiles of the illustrated look, one design for each kind of land. */
import type { Terrain } from '../../../../engine/src/index.ts';
import { claypit } from './claypit.ts';
import { field } from './field.ts';
import { forest } from './forest.ts';
import { mountain } from './mountain.ts';
import { pasture } from './pasture.ts';
import type { Model } from './scene.ts';
import { wasteland } from './wasteland.ts';

const DESIGNS: Record<Terrain, () => Model> = { forest, pasture, field, claypit, mountain, wasteland };
const built = new Map<Terrain, Model>();

export function tile(terrain: Terrain): Model {
  let model = built.get(terrain);
  if (!model) built.set(terrain, model = DESIGNS[terrain]());
  return model;
}
