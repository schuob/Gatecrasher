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
- **Gates** change every unit that walks through them:
  - **x3** (cyan): each unit becomes three. The copies can't use the same gate again.
  - **+20** (blue): hands out one bonus unit per passing unit until its pool
    runs dry, then greys out.
  - **-10** (red): swallows the next ten units, then greys out.
  - **÷2** (red): only every second unit gets through.
- **Hazards** appear later: gates that slide, spinning blade bars that pop
  units, splitter walls that fork the stream, and shrink fields that turn units
  into half-size, half-strength minis.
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
  thousands of units stay cheap. Levels, launchers, mobs, champions and the
  economy are plain data. Node tests cover gate math, the tug of war, winning
  and losing, scoring and stars, and the economy.
- `src/client` is the browser client, rendered with
  [Three.js](https://threejs.org/) in a "Neon Arcade" look: a dark synth-grid
  arena, glowing gates and units, a magenta enemy tower and a bloom pass
  (switch it off with **F**). Each mob type is one instanced mesh. The HUD and
  menus are HTML and CSS over the canvas. Music and sound effects are
  synthesized live with WebAudio: a small step sequencer plays a synthwave
  theme for the menus and one for each world.
  - `game/` runs the simulation at its fixed tick and turns its events into
    effects and sound.
  - `render/` builds the arena, crowd, effects and the model-loading seam.
  - `hud/`, `audio/` and `input.ts` hold the overlay, sound and controls.

### Models

Every model has a simple procedural placeholder. To swap one for a real model,
put `<name>.glb` in `public/models/` and add its name to
`public/models/manifest.json`:

- Units (one instanced mesh each): `pip`, `ninja`, `bat`, `knight`,
  `bear`, `brute`, `gus`, `zaplynx`, `frostmane`, `echo`, and the
  loot pickups `coin` and `brick`. All meshes in the file are merged into one
  shape, centred, stood on the ground and scaled to one unit tall, facing -Z.
  Colour comes from the team tint, so model them in white or light grey.
- Scenery: `tower` and `cannon` are used as whole scenes with their own
  materials.

The game needs a browser with WebGL 2.

## Credits

Music and sound effects: original, generated in code for Gatecrasher. Design,
art and code: original to this project. See [CREDITS.md](CREDITS.md) for the
open-source libraries it uses.

## License

MIT. All names, art and levels in this project are original. See
[CREDITS.md](CREDITS.md) for the third-party libraries it uses.
