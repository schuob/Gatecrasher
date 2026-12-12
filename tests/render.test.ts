import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runAuto } from '../src/sim/autoplay';
import { BASE_MODS, Battle } from '../src/sim/battle';
import { LEVELS } from '../src/sim/levels';
import { Arena } from '../src/client/render/arena';
import { Crowd } from '../src/client/render/crowd';
import { Fx } from '../src/client/render/fx';
import { loadModels, PROP_MODELS, UNIT_MODELS } from '../src/client/render/models';

// Render-side smoke tests that need no WebGL context: geometry, instancing and pooled effects.

describe('model seam', () => {
  it('falls back to a unit-height placeholder for every model when no glTF is listed', async () => {
    const models = await loadModels();
    assert.deepEqual(models.loaded, []);
    for (const name of [...UNIT_MODELS, ...PROP_MODELS]) {
      const g = models.geometry(name);
      g.computeBoundingBox();
      const b = g.boundingBox;
      assert.ok(b, name);
      assert.ok(Math.abs(b.max.y - b.min.y - 1) < 1e-3, `${name} is 1 unit tall`);
      assert.ok(Math.abs(b.min.y) < 1e-3, `${name} stands on y = 0`);
      assert.ok(g.getAttribute('normal'), `${name} has normals`);
    }
    assert.equal(models.scene('tower'), null);
  });
});

describe('scene objects', () => {
  it('draws a mid-battle crowd, arena and effects without errors', async () => {
    const models = await loadModels();
    const arena = new Arena(models);
    const crowd = new Crowd(models);
    const fx = new Fx();
    const lv = LEVELS[4];
    assert.ok(lv);
    const b = runAuto(new Battle({ level: lv, difficulty: 'normal', loadout: { launcher: 'trident', mob: 'pip', champion: 'frostmane' }, mods: BASE_MODS, seed: 2 }), undefined, 12);
    assert.ok(b.units.n > 10);
    crowd.update(b, 0.5, 1.25);
    arena.update(b, 0.5, 1.25, 1 / 60);
    for (let i = 0; i < 200; i++) fx.burst(0, 5, 0.5, 5, 0xff00ff, { streaks: 0.5 });
    fx.cone(0, 1, 0.6, 0, 0.4, 30, 0xff8800, 6, 0.4, 0.3, 0.5);
    fx.puff(0, 3, 0.5, 20, 0x333333);
    fx.chunks(0, 6, 0.5, 30, 0xff9a1f);
    fx.ring(0, 5, 0xffffff, 3);
    fx.bolt([0, 1, 1, 2, 2, 3], 0xffe600);
    for (let i = 0; i < 40; i++) fx.update(1 / 60);
    arena.update(null, 1, 2, 1 / 60);
    crowd.update(null, 1, 2);
  });
});
