# Gatecrasher

*Multiply your crowd. Crash the gate.*

Gatecrasher is a math crowd-shooter that runs in your web browser. You hold a
cannon at the bottom of a neon lane and fire a stream of little blue units up
toward an enemy tower. Shoot them through the right gates to multiply your
crowd, steer around the gates that eat it, and fight off the red waves the
tower sends back down. It's a homage to the mobile crowd-runner games, with its
own world, rules, art and music.

**Play it:** https://schuob.github.io/Gatecrasher/

## How to play

- **Hold** (mouse, finger, or **Space**) to fire a steady stream. **Drag** left
  and right (or **A**/**D**, **←**/**→**) to slide the cannon along its rail.
  Let go to stop firing.
- The arena has **three lanes**. Rows of gates and obstacles keep scrolling
  down the lanes toward you; your cannon slides freely across all three, so
  pick the lane with the best gates as each row arrives.
- **Gates** change every unit that walks through them:
  - **x3** (cyan): each unit becomes three. The copies can't use the same gate again.
  - **+20** (blue): hands out one bonus unit per passing unit until its pool
    runs dry, then greys out.
  - **-10** (red): swallows the next ten units, then greys out.
  - **/2** (red): only every second unit gets through.
- **Breaker blocks** sit still in a lane with a big number on them. Every unit
  that runs into one chips its attack off the number and is used up; at zero
  the block shatters (and pays a little gold) and the lane opens again.
  Nothing else spawns in a lane while a block holds it.
- **Hazards** appear later in the lanes: spinning blade bars that pop units,
  splitter walls that fork the stream, and shrink fields that turn units into
  half-size, half-strength minis.
- **Fair rows:** every row has at least one lane that won't hurt you, a lane
  never gets multiply gates twice in a row, at most two lanes hold a breaker
  block at once, and block numbers are capped for each world.
- **Tug of war:** blue and red units trade HP one for one when they meet, so a
  3-HP Iron Knight cancels three 1-HP grunts. Every unit that reaches the tower
  hits its HP bar. Knock it to zero to win, then grab the gold coins and blue
  bricks it bursts into during the 5-second loot swarm.
- **Don't let a red through.** If any red unit reaches your cannon line, you
  lose on the spot. The red band at the bottom glows when they get close.
- **Champions:** every shot fills the yellow meter. When it's full, **let go**
  to launch your champion: Granite Gus, Zaplynx, Frostmane or Echo Prime. Once
  your Command Hall reaches level 3, damage dealt by your champion fills a
  second meter that fires their **ultimate** automatically.
- **Score:** Victory 1000, plus Speed (20 per second under par), Efficiency
  (tower damage per unit fired), Safety (fewer reds in the danger band) and the
  loot you collect. One star for a win; two and three stars for high scores.
  Best score and stars are kept for every level and difficulty.
- **Between battles**, spend gold and bricks at your **Base** (Command Hall,
  Forge, Barracks, Hero Shrine, Coin Mint) and buy **Cards** that power up your
  mobs and champions. Your progress is saved in the browser.
- **Esc** pauses. **M** turns sound on or off, **F** switches to low effects if
  the game runs slowly. Both are remembered.

There are 15 levels in three worlds (Meadow, Canyon, Fortress), each on Easy,
Normal and Hard. Hard opens once you've won a level on Normal, and pays double loot.
A level always deals the same rows on the same difficulty, so star scores are
comparable; Hard deals more and bigger red gates, faster lanes and tougher blocks.

## Running it locally

```
npm install
npm run dev      # http://localhost:5174/
npm test
npm run build    # static files in dist/
npm run balance  # scripted-player report for every level and difficulty
```

## How it's built

- `src/sim` holds the game rules: a fixed-tick (30 Hz), deterministic
  simulation in plain TypeScript with no graphics or browser code. Units live
  in struct-of-arrays typed arrays, contacts use a spatial hash grid, and past
  a soft cap a gate grows a unit's stack count instead of spawning new ones, so
  thousands of units stay cheap. Launchers, mobs, champions and the economy
  are plain data. Each level is a **spawn recipe** (`levels.ts`): row timing,
  lane scroll speed, odds of each gate and obstacle, gate value ranges,
  breaker timing and HP, the tower and its red waves, and par time.
  `lanes.ts` turns a recipe into rows of three lanes with an RNG seeded only
  by level and difficulty, and enforces the fairness rules above. Node tests
  cover gate math, lane spawning (determinism and fairness), breaker blocks,
  moving-gate collisions, the tug of war, winning and losing, scoring and
  stars, and the economy. `npm run balance` plays every level and difficulty
  with a scripted player; all 45 are won with 2 or 3 stars.
- `src/client` is the browser client, rendered with
  [Three.js](https://threejs.org/) in a "Neon Arcade" look: a dark synth-grid
  arena, glowing gates and units, a magenta enemy tower and a bloom pass
  (switch it off with **F**). Each mob type is one instanced mesh. Effects come
  from preallocated pools: additive sparks and velocity streaks, soft smoke,
  instanced tumbling debris, shockwave rings and lightning, with a different
  muzzle effect for each launcher. Low effects and the system's reduce-motion
  setting cut particle counts (reduce motion also stops camera shake). Gate and
  breaker numbers are bold HTML plates projected over the 3D scene so they
  stay sharp. The HUD and menus are HTML and CSS over the canvas. Music and sound effects are
  synthesized live with WebAudio: a small step sequencer plays a synthwave
  theme for the menus and one for each world.
  - `game/` runs the simulation at its fixed tick and turns its events into
    effects and sound.
  - `render/` builds the arena, crowd, effects and the model-loading seam.
  - `hud/`, `audio/` and `input.ts` hold the overlay, sound and controls.
  - `testmode.ts` reads URL switches used for automated screenshots, for
    example `?level=7&auto=1&ff=10&seed=3&unlock=1` jumps into level 7 with the
    scripted player, 10 seconds in. Nothing is saved in that mode.

### Models

The 3D models are original low-poly designs built by a Blender Python script,
`blender/build_models.py`: every unit, champion, pickup, the enemy tower and
the cannon is assembled from code (primitives placed with transforms, plus a
seeded rock and fur jitter), so they can be rebuilt and tweaked without
hand-editing meshes. The script exports one `.glb` per model into
`public/models/` and rewrites `public/models/manifest.json`; the game loads
whatever the manifest lists and falls back to simple placeholder shapes for
anything missing.

```
npm run models          # rebuild public/models/*.glb (needs Blender 4.2 or newer)
npm run models:sheet    # render models-sheet.png, a contact sheet of every model (needs ffmpeg)
```

Set `BLENDER=/path/to/blender` if Blender isn't in `/Applications`. The build
prints each model's triangle count against its budget and fails if one goes
over: mobs 300, champions 1500, coin and brick 100, tower 4000, cannon 1500.

- Units (one instanced mesh each): `pip`, `ninja`, `bat`, `knight`,
  `bear`, `brute`, `gus`, `zaplynx`, `frostmane`, `echo`, and the
  loot pickups `coin` and `brick`. The game merges the file into one shape,
  stands it on the ground, scales it to one unit tall and tints it with the
  team colour, so these are exported untextured, light grey, facing -Z.
- Scenery: `tower` and `cannon` are used as whole scenes with their own
  emissive Neon Arcade materials.

The game needs a browser with WebGL 2.

## Credits

Music and sound effects: original, generated in code for Gatecrasher. Design,
art and code: original to this project. See [CREDITS.md](CREDITS.md) for the
open-source libraries it uses.

## License

MIT. All names, art and levels in this project are original. See
[CREDITS.md](CREDITS.md) for the third-party libraries it uses.
