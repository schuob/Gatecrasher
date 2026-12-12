export const CSS = `
:root {
  --bg: #0b0820; --grid: #6a2cff; --magenta: #ff2bd6; --cyan: #00e5ff; --red: #ff3b6b; --blue: #38b6ff; --yellow: #ffe600; --gold: #ffc93a;
  --text: #f4f0ff; --dim: #a79fd0; --ink: #07051a; --panel: rgba(20, 12, 52, 0.86);
  --font: "Avenir Next", "SF Pro Rounded", ui-rounded, "Arial Rounded MT Bold", system-ui, -apple-system, "Segoe UI", sans-serif;
}
#stage { position: relative; margin: 0 auto; overflow: hidden; max-width: 100%; flex: none; touch-action: none; box-shadow: 0 0 80px rgba(106,44,255,0.35); }
#stage canvas { display: block; position: absolute; inset: 0; }
#ui { container-type: size; position: absolute; inset: 0; pointer-events: none; font-family: var(--font); color: var(--text); user-select: none; -webkit-user-select: none; }
#ui * { box-sizing: border-box; }
#ui .layer { position: absolute; inset: 0; }
#ui .hidden { display: none !important; }
#ui button { font-family: var(--font); pointer-events: auto; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.glowtext { text-shadow: 0 0 8px currentColor, 0 0 22px currentColor; }

/* Buttons */
.btn { border: 2px solid var(--cyan); background: linear-gradient(180deg, rgba(0,229,255,0.22), rgba(0,229,255,0.06)); color: #e9fdff; font-weight: 900; font-size: 15px; letter-spacing: 1.5px; text-transform: uppercase; padding: 10px 18px; border-radius: 12px; box-shadow: 0 0 14px rgba(0,229,255,0.45), inset 0 0 12px rgba(0,229,255,0.2); transition: transform 0.08s, filter 0.1s; }
.btn:hover { filter: brightness(1.2); }
.btn:active { transform: scale(0.96); }
.btn.magenta { border-color: var(--magenta); background: linear-gradient(180deg, rgba(255,43,214,0.3), rgba(255,43,214,0.08)); box-shadow: 0 0 16px rgba(255,43,214,0.55), inset 0 0 12px rgba(255,43,214,0.25); color: #fff0fc; }
.btn.yellow { border-color: var(--yellow); background: linear-gradient(180deg, rgba(255,230,0,0.32), rgba(255,180,0,0.1)); box-shadow: 0 0 18px rgba(255,230,0,0.5), inset 0 0 12px rgba(255,230,0,0.25); color: #fffbe0; }
.btn.ghost { border-color: rgba(167,159,208,0.6); background: rgba(20,12,52,0.6); box-shadow: none; color: var(--dim); }
.btn:disabled { opacity: 0.38; filter: grayscale(0.7); cursor: default; transform: none; }
.btn.big { font-size: 24px; padding: 14px 30px; border-radius: 16px; letter-spacing: 3px; }
.iconbtn { width: 42px; height: 42px; border-radius: 12px; border: 2px solid rgba(167,159,208,0.7); background: rgba(20,12,52,0.7); color: var(--text); font-size: 18px; font-weight: 900; display: flex; align-items: center; justify-content: center; padding: 0; }
.iconbtn.off { color: var(--red); border-color: var(--red); }

/* Panels */
.panel { background: var(--panel); border: 2px solid rgba(138,92,255,0.7); border-radius: 18px; box-shadow: 0 0 24px rgba(106,44,255,0.35), inset 0 0 30px rgba(106,44,255,0.12); }
.screen { position: absolute; inset: 0; display: flex; flex-direction: column; pointer-events: auto; background: linear-gradient(180deg, rgba(11,8,32,0.55), rgba(11,8,32,0.82) 40%, rgba(11,8,32,0.92)); }
.screen.clear { background: none; pointer-events: none; }
.scroll { flex: 1; overflow-y: auto; overflow-x: hidden; padding: 10px 14px 18px; -webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: #4a2c9a transparent; }
.topbar { display: flex; align-items: center; gap: 10px; padding: 12px 14px 8px; }
.topbar .sp { flex: 1; }
.bottombar { display: flex; gap: 12px; padding: 10px 14px 16px; justify-content: center; }
.res { display: flex; align-items: center; gap: 6px; font-weight: 900; font-size: 17px; padding: 6px 12px 6px 8px; border-radius: 999px; background: rgba(7,5,26,0.75); border: 1.5px solid rgba(138,92,255,0.6); }
.coin { display: inline-block; width: 16px; height: 16px; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #fff4b8, #ffc93a 45%, #c47f00); box-shadow: 0 0 8px rgba(255,201,58,0.9); flex: none; }
.brick { display: inline-block; width: 18px; height: 12px; border-radius: 3px; background: linear-gradient(180deg, #9fdcff, #2f9bff 55%, #1559c0); box-shadow: 0 0 8px rgba(56,182,255,0.9); flex: none; }
.coin.sm { width: 12px; height: 12px; } .brick.sm { width: 13px; height: 9px; }

/* Title / map */
.logo { font-style: italic; font-weight: 900; letter-spacing: 2px; line-height: 1; background: linear-gradient(180deg, #ffffff 0%, #9ff6ff 40%, #00e5ff 60%, #ff2bd6 100%); -webkit-background-clip: text; background-clip: text; color: transparent; filter: drop-shadow(0 0 10px rgba(0,229,255,0.6)) drop-shadow(0 0 22px rgba(255,43,214,0.5)); transform: skewX(-8deg); }
.logo.big { font-size: 38px; font-size: min(64px, 11.4cqw); max-width: 100%; box-sizing: border-box; letter-spacing: 0.02em; text-align: center; margin: 8px 0 2px; padding: 0 0.12em; white-space: nowrap; }
.logo.sm { font-size: 20px; }
.tagline { text-align: center; color: var(--dim); font-weight: 700; font-size: 13px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 8px; }
.world { margin: 14px 0 6px; padding: 12px 12px 14px; }
.world h2 { margin: 0; font-size: 20px; font-style: italic; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; }
.world .sub { color: var(--dim); font-size: 12px; font-weight: 700; margin-top: 2px; display: flex; justify-content: space-between; }
.world.w0 { border-color: rgba(0,229,255,0.7); } .world.w0 h2 { color: var(--cyan); }
.world.w1 { border-color: rgba(255,170,60,0.7); } .world.w1 h2 { color: #ffb347; }
.world.w2 { border-color: rgba(255,43,214,0.7); } .world.w2 h2 { color: var(--magenta); }
.nodes { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; margin-top: 12px; }
.node { display: flex; flex-direction: column; align-items: center; gap: 4px; background: none; border: none; color: var(--text); padding: 0; }
.node .disc { width: 48px; height: 48px; width: min(52px, 12.5cqw); height: min(52px, 12.5cqw); border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 22px; font-weight: 900; border: 3px solid var(--cyan); background: radial-gradient(circle at 40% 35%, rgba(0,229,255,0.45), rgba(10,6,40,0.9) 70%); box-shadow: 0 0 14px rgba(0,229,255,0.6); transition: transform 0.1s; }
.node:active .disc { transform: scale(0.92); }
.node.next .disc { animation: pulse 1.2s ease-in-out infinite; border-color: var(--yellow); box-shadow: 0 0 18px rgba(255,230,0,0.8); }
.node.locked { opacity: 0.4; cursor: default; }
.node.locked .disc { border-color: #5a5670; box-shadow: none; background: rgba(10,6,40,0.8); font-size: 18px; }
.node .nm { font-size: 10px; font-weight: 800; color: var(--dim); text-align: center; line-height: 1.1; min-height: 22px; }
.stars { display: flex; gap: 2px; justify-content: center; }
.star { width: 13px; height: 13px; background: #3a325c; clip-path: polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%); }
.star.on { background: var(--yellow); filter: drop-shadow(0 0 4px rgba(255,230,0,0.9)); }
.stars.big .star { width: 54px; height: 54px; }
.stars.big { gap: 10px; margin: 6px 0 4px; }
.stars.big .star.on { animation: starpop 0.45s cubic-bezier(.2,1.6,.4,1) both; }
@keyframes starpop { from { transform: scale(0) rotate(-40deg); } to { transform: scale(1) rotate(0); } }
@keyframes pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.08); } }

/* Loadout */
.title { font-size: 22px; font-weight: 900; font-style: italic; letter-spacing: 1px; text-transform: uppercase; }
.sect { margin: 12px 0 6px; font-size: 11px; font-weight: 900; letter-spacing: 2px; color: var(--dim); text-transform: uppercase; }
.tip { color: #d8d0ff; font-size: 14px; font-weight: 600; margin: 4px 0 2px; }
.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(92px, 100%), 1fr)); gap: 8px; }
.tile { text-align: left; border-radius: 12px; border: 2px solid rgba(138,92,255,0.55); background: rgba(20,12,52,0.75); color: var(--text); padding: 8px 9px; min-height: 66px; display: flex; flex-direction: column; gap: 3px; }
.tile .nm { font-weight: 900; font-size: 13px; line-height: 1.1; }
.tile .d { font-size: 10.5px; color: var(--dim); font-weight: 600; line-height: 1.2; }
.tile.sel { border-color: var(--cyan); box-shadow: 0 0 14px rgba(0,229,255,0.55), inset 0 0 14px rgba(0,229,255,0.18); }
.tile.locked { opacity: 0.45; cursor: default; }
.tier { font-size: 10px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; }
.tile .tier { font-size: 10px; font-weight: 900; letter-spacing: 1px; text-transform: uppercase; }
.t0 { color: #c8c4d8; } .t1 { color: #5cc8ff; } .t2 { color: #c27bff; } .t3 { color: var(--gold); }
.tabs { display: flex; gap: 8px; }
.tabs .tile { flex: 1; align-items: center; min-height: 0; padding: 9px 4px; text-align: center; }
.diffinfo { margin-top: 8px; padding: 10px 12px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; font-size: 13px; font-weight: 700; }
.diffinfo .k { color: var(--dim); }
.diffinfo .v { text-align: right; }

/* Results */
.result { display: flex; flex-direction: column; align-items: center; justify-content: center; flex: 1; padding: 16px; }
.result h1 { margin: 0; font-size: clamp(44px, 14vw, 64px); font-weight: 900; font-style: italic; letter-spacing: 3px; }
.result h1.win { color: var(--cyan); text-shadow: 0 0 10px var(--cyan), 0 0 34px var(--cyan), 0 0 60px var(--magenta); }
.result h1.lose { color: var(--red); text-shadow: 0 0 10px var(--red), 0 0 34px var(--red); }
.breakdown { width: min(100%, 340px); padding: 12px 16px; margin: 8px 0; }
.breakdown .row { display: flex; justify-content: space-between; font-weight: 800; font-size: 15px; padding: 3px 0; opacity: 0; animation: rowin 0.3s ease-out forwards; }
.breakdown .row .k { color: var(--dim); }
.breakdown .row.total { border-top: 1.5px solid rgba(138,92,255,0.6); margin-top: 6px; padding-top: 8px; font-size: 20px; }
.breakdown .row.total .v { color: var(--yellow); text-shadow: 0 0 10px rgba(255,230,0,0.7); }
@keyframes rowin { from { opacity: 0; transform: translateX(-12px); } to { opacity: 1; transform: none; } }
.loot { display: flex; gap: 12px; margin: 4px 0 10px; }
.badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-weight: 900; font-size: 12px; letter-spacing: 1.5px; text-transform: uppercase; background: var(--magenta); color: #fff; box-shadow: 0 0 14px var(--magenta); animation: pulse 1s infinite; }
.note { color: var(--dim); font-size: 13px; font-weight: 700; margin: 4px 0; text-align: center; }

/* Base & cards */
.bldg { padding: 12px; margin-bottom: 10px; display: grid; grid-template-columns: 1fr auto; gap: 4px 10px; align-items: center; }
.bldg .nm { font-weight: 900; font-size: 16px; }
.bldg .d { font-size: 12px; color: var(--dim); font-weight: 600; grid-column: 1 / -1; }
.bldg .eff { font-size: 12px; color: #9ff6ff; font-weight: 700; grid-column: 1 / -1; }
.pips { display: flex; gap: 4px; margin-top: 4px; }
.pips i { width: 16px; height: 6px; border-radius: 3px; background: #3a325c; }
.pips i.on { background: var(--cyan); box-shadow: 0 0 6px var(--cyan); }
.cost { display: flex; gap: 8px; align-items: center; font-weight: 800; font-size: 13px; justify-content: flex-end; }
.cost .bad { color: var(--red); }
.upg { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.upg .btn { padding: 8px 14px; font-size: 13px; }
.why { font-size: 11px; color: var(--red); font-weight: 700; }
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(140px, 100%), 1fr)); gap: 10px; }
.card { padding: 10px; display: flex; flex-direction: column; gap: 4px; }
.card .nm { font-weight: 900; font-size: 14px; }
.card .d { font-size: 11px; color: var(--dim); font-weight: 600; flex: 1; }
.card .btn { padding: 7px 8px; font-size: 11px; letter-spacing: 0.5px; margin-top: 4px; }
.card.tier3 { border-color: var(--gold); box-shadow: 0 0 18px rgba(255,201,58,0.4); }

/* Narrow phones (360-430 px): keep top bars on one line and text inside the stage. */
.topbar { min-width: 0; }
.topbar > * { flex: none; }
.topbar .sp { flex: 1 1 0; min-width: 0; }
.topbar .title { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: min(22px, 5.4cqw); }
.topbar > div:last-child { min-width: 0; }
.title.level { font-size: min(26px, 6.6cqw); line-height: 1.1; margin: 2px 0 2px; }
.tagline { font-size: min(13px, 3.3cqw); letter-spacing: min(2px, 0.4cqw); white-space: nowrap; }
@container (max-width: 440px) {
  .topbar { gap: 6px; padding: 10px 10px 6px; }
  .res { font-size: 14px; padding: 5px 9px 5px 6px; gap: 5px; }
  .scroll { padding: 8px 10px 16px; }
  .world { padding: 10px 8px 12px; }
  .world h2 { font-size: min(20px, 5.2cqw); }
  .world .sub { font-size: 11px; gap: 8px; }
  .nodes { gap: 4px; }
  .node .nm { font-size: 9px; }
}

/* Gate and breaker number plates (projected over the canvas) */
.labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.glabel { position: absolute; left: 0; top: 0; font-weight: 900; font-size: 24px; line-height: 1; color: #fff; padding: 0.1em 0.34em 0.12em; border-radius: 0.3em; border: 0.09em solid rgba(255,255,255,0.92); white-space: nowrap; letter-spacing: 0.01em; paint-order: stroke fill; -webkit-text-stroke: 0.1em #07051a; text-shadow: 0 0.07em 0 #07051a; box-shadow: 0 0.12em 0 rgba(7,5,26,0.65), 0 0 0.6em var(--glow, rgba(0,229,255,0.55)); will-change: transform; }
.glabel.mul { background: linear-gradient(180deg, #19c6e6, #0089b0); --glow: rgba(0,229,255,0.7); }
.glabel.add { background: linear-gradient(180deg, #3d8bff, #1d4fd0); --glow: rgba(56,140,255,0.7); }
.glabel.sub { background: linear-gradient(180deg, #ff4f78, #c4163f); --glow: rgba(255,59,107,0.7); }
.glabel.div { background: linear-gradient(180deg, #e8336a, #9c1240); --glow: rgba(255,59,107,0.6); }
.glabel.off { background: #3f3b55; border-color: rgba(255,255,255,0.45); color: #c9c4dc; box-shadow: none; }
.glabel.block { background: linear-gradient(180deg, #ffcf3a, #ff8a1f); color: #fff; border-color: #fff6cc; --glow: rgba(255,170,40,0.75); border-radius: 0.2em; padding: 0.06em 0.3em 0.1em; }

/* Battle HUD */
.hud { position: absolute; inset: 0; pointer-events: none; }
.hud .top { position: absolute; left: 10px; right: 10px; top: 10px; display: flex; gap: 10px; align-items: flex-start; }
.towerbar { flex: 1; padding: 6px 10px 8px; }
.towerbar .row { display: flex; justify-content: space-between; font-size: 11px; font-weight: 900; letter-spacing: 1.5px; color: #ffc4f3; text-transform: uppercase; }
.bar { position: relative; height: 12px; margin-top: 5px; border-radius: 999px; background: rgba(7,5,26,0.9); border: 1.5px solid rgba(255,43,214,0.7); overflow: hidden; }
.bar .fill { position: absolute; inset: 0; width: 100%; background: linear-gradient(90deg, #ff2bd6, #ff7ae6); box-shadow: 0 0 12px var(--magenta); transition: width 0.12s linear; }
.bar .shield { position: absolute; inset: 0; width: 0; background: repeating-linear-gradient(135deg, rgba(160,120,255,0.95) 0 6px, rgba(110,80,255,0.95) 6px 12px); box-shadow: 0 0 10px #8b5cff; transition: width 0.12s linear; }
.crowd { position: absolute; left: 0; top: 0; transform: translate(-50%, -100%); font-weight: 900; font-size: 22px; color: #fff; padding: 2px 12px; border-radius: 999px; background: rgba(12,40,90,0.8); border: 2px solid var(--blue); box-shadow: 0 0 14px rgba(56,182,255,0.8); white-space: nowrap; transition: opacity 0.2s; }
.meters { position: absolute; left: 10px; right: 10px; bottom: 12px; display: flex; flex-direction: column; gap: 5px; align-items: stretch; }
.meter { padding: 6px 10px 7px; }
.meter .row { display: flex; justify-content: space-between; font-size: 11px; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; color: #fff7b0; }
.meter .bar { border-color: rgba(255,230,0,0.7); height: 10px; }
.meter .bar .fill { background: linear-gradient(90deg, #ffb800, #ffe600); box-shadow: 0 0 12px var(--yellow); }
.meter.full { border-color: var(--yellow); box-shadow: 0 0 20px rgba(255,230,0,0.7); animation: pulse 0.6s infinite; }
.meter.ult .bar .fill { background: linear-gradient(90deg, #ffe600, #fff6a0); }
.toast { position: absolute; left: 50%; top: 20%; transform: translateX(-50%); width: min(90%, 360px); text-align: center; padding: 10px 14px; font-weight: 800; font-size: 15px; transition: opacity 0.5s; }
.banner { position: absolute; left: 0; right: 0; top: 38%; text-align: center; font-weight: 900; font-style: italic; font-size: clamp(30px, 10vw, 46px); letter-spacing: 2px; opacity: 0; pointer-events: none; }
.banner.show { animation: banner 1.4s ease-out forwards; }
@keyframes banner { 0% { opacity: 0; transform: scale(1.8); } 15% { opacity: 1; transform: scale(1); } 75% { opacity: 1; } 100% { opacity: 0; transform: scale(0.96) translateY(-10px); } }
.flash { position: absolute; inset: 0; opacity: 0; pointer-events: none; }
.flash.go { animation: flash 0.6s ease-out; }
@keyframes flash { from { opacity: 0.75; } to { opacity: 0; } }
.dangerglow { position: absolute; inset: 0; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at 50% 100%, rgba(255,59,107,0.55), rgba(255,59,107,0) 55%); transition: opacity 0.25s; }
.hint { position: absolute; left: 0; right: 0; bottom: 22%; text-align: center; font-weight: 900; letter-spacing: 2px; font-size: 16px; text-transform: uppercase; color: #e9fdff; text-shadow: 0 0 10px var(--cyan); animation: pulse 1.2s infinite; }
.pause { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(7,5,26,0.7); pointer-events: auto; }
.pause .box { padding: 22px; display: flex; flex-direction: column; gap: 12px; width: min(80%, 300px); text-align: center; }
.pause .box b { font-size: 28px; font-style: italic; letter-spacing: 3px; }
.keys { font-size: 11px; color: var(--dim); font-weight: 700; line-height: 1.5; }
`;
