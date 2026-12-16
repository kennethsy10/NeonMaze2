// ─────────────────────────────────────────────────────────────
// NEON MAZE — in-game screen: canvas + HUD overlays + pause +
// mobile D-pad / swipe. Engine lives in a ref; HUD polls via
// throttled snapshots emitted by the engine.
// ─────────────────────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import {
  Heart, Shield, Coins, Pause, Play, Volume2, VolumeX, Home, RotateCcw, Zap, LogOut, CheckCheck,
  ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Bot, Shirt, Flame, Wind, Clock, Magnet, Gauge, Sparkles,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { ArcadeBackdrop } from './ArcadeScene';
import RunnerSprite from './RunnerSprite';
import { EndRunModal } from './Modals';
import { GameEngine, type HudSnapshot, type RunEndPayload } from '../game/engine';
import { sound } from '../game/audio';
import { getLevel, formatLevel, PUSHER, pusherTier, CAPES, GADGETS, DIFFICULTIES, MELON_COINS, MELON_INTERVAL, heroById } from '../game/data';
import type { SaveData, RunProgress, RunResult } from '../game/save';
import './play.css';

const POWERUP_HUD_ICONS: Record<string, LucideIcon> = {
  sonic: Gauge, magnet: Magnet, chrono: Clock, nova: Sparkles, aero: Wind, overdrive: Flame, pulse: Zap,
};

interface GameScreenProps {
  save: SaveData;
  sector: number;
  muted: boolean;
  endSummary: RunResult | null;
  onRunComplete: (p: RunEndPayload) => void;
  onProgress: (p: RunProgress) => void;
  onSignOut: () => void;
  storageOk: boolean;
  onToggleMute: () => void;
  onQuit: () => void;
  onRetry: () => void;
  onNextSector: () => void;
  onOpenShop: () => void;
}

export default function GameScreen(props: GameScreenProps) {
  const { save, sector, endSummary } = props;
  const callbacks = useRef(props);
  callbacks.current = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [paused, setPaused] = useState(false);
  const touchAnchor = useRef<{ x: number; y: number } | null>(null);
  const sectorDef = getLevel(sector);
  // Buying a new runner from the result screen affects the next attempt only.
  const runHero = useRef(save.heroId).current;
  const runPusherLevel = useRef(save.pusherLevel).current;
  const hero = heroById(runHero);
  const difficulty = DIFFICULTIES.find(d => d.id === save.difficulty) ?? DIFFICULTIES[1];

  /* ── engine lifecycle ── */
  useEffect(() => {
    if (!canvasRef.current) return;
    sound.ensure();
    sound.setMuted(props.muted);
    sound.startBgm();
    const engine = new GameEngine({
      canvas: canvasRef.current,
      save,
      sector,
      onHud: setHud,
      onEnd: (payload) => { sound.stopBgm(); callbacks.current.onRunComplete(payload); },
      onProgress: payload => callbacks.current.onProgress(payload),
    });
    engineRef.current = engine;
    engine.start();
    const checkpoint = () => engine.flushProgress();
    const hide = () => {
      if (document.hidden) { engine.setPaused(true); setPaused(true); }
    };
    window.addEventListener('pagehide', checkpoint);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pagehide', checkpoint);
      document.removeEventListener('visibilitychange', hide);
      engine.destroy(); engineRef.current = null; sound.stopBgm();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── pause & mute keys ── */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (endSummary) return;
        const next = !engineRef.current?.paused;
        engineRef.current?.setPaused(next); setPaused(next);
      } else if (e.code === 'KeyM') callbacks.current.onToggleMute();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endSummary]);

  const setDir = (d: 'up' | 'down' | 'left' | 'right') => engineRef.current?.setDirection(d);
  const leaveRun = (action: () => void) => { engineRef.current?.flushProgress(); action(); };
  const togglePause = () => {
    sound.uiClick(); const next = !engineRef.current?.paused;
    engineRef.current?.setPaused(next); setPaused(next);
  };

  /* ── swipe steering ── */
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; touchAnchor.current = { x: t.clientX, y: t.clientY }; };
  const onTouchMove = (e: React.TouchEvent) => {
    const a = touchAnchor.current; if (!a) return;
    const t = e.touches[0];
    const dx = t.clientX - a.x, dy = t.clientY - a.y;
    if (Math.hypot(dx, dy) > 32) {
      if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 'right' : 'left'); else setDir(dy > 0 ? 'down' : 'up');
      touchAnchor.current = { x: t.clientX, y: t.clientY };
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const a = touchAnchor.current; touchAnchor.current = null;
    if (!a) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - a.x, dy = t.clientY - a.y;
    if (Math.hypot(dx, dy) > 24) {
      if (Math.abs(dx) > Math.abs(dy)) setDir(dx > 0 ? 'right' : 'left'); else setDir(dy > 0 ? 'down' : 'up');
    }
  };

  const pelletsPct = hud ? Math.ceil(hud.pelletsLeft / Math.max(1, hud.pelletsTotal) * 100) : 100;
  const pelletCount = hud ? hud.pelletsTotal - hud.pelletsLeft : 0;
  const weapon = pusherTier(runPusherLevel);
  const cape = save.capeId ? CAPES.find(c => c.id === save.capeId) ?? null : null;
  const gadget = save.gadgetId ? GADGETS.find(g => g.id === save.gadgetId) ?? null : null;

  return (
    <div className="play-view relative h-dvh w-full select-none overflow-hidden bg-[#090a15] text-slate-100">
      <ArcadeBackdrop />

      {/* ══════════ TOP HUD BAR ══════════ */}
      <div className="play-bar absolute inset-x-0 top-0 z-20 grid grid-cols-[1fr_auto_1fr] items-start gap-2 bg-gradient-to-b from-[#07081a]/90 to-transparent px-3 pb-4 pt-2 sm:px-5">
        {/* left — level + difficulty + hearts */}
        <div className="flex items-center gap-3">
          <div className="hidden w-12 shrink-0 sm:block" title={hero.name}><RunnerSprite id={runHero} /></div>
          <div className="flex flex-col gap-1">
            <div className="font-mono text-[11px] uppercase tracking-wider text-slate-300 sm:text-sm">
              LVL {formatLevel(sector)} <span className="hidden md:inline" style={{ color: sectorDef.accent }}>· {sectorDef.name} </span>
              <span className="ml-1 rounded-sm border px-1 py-0.5 text-[10px] font-bold tracking-wide sm:text-xs" style={{ color: difficulty.color, borderColor: difficulty.color + '66', background: difficulty.color + '14' }}>{difficulty.name}</span>
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5">
              {Array.from({ length: hud?.maxHearts ?? difficulty.hearts }).map((_, i) => (
                <Heart key={i} size={17}
                  className={i < (hud?.hearts ?? difficulty.hearts) ? 'fill-rose-500 text-rose-400 drop-shadow-[0_0_6px_rgba(255,0,84,0.7)]' : 'text-slate-700'}
                  strokeWidth={2} />
              ))}
              {(hud?.shield ?? 0) > 0 && (
                <span className="ml-1 flex items-center gap-1 rounded border border-sky-400/40 bg-sky-400/10 px-1 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                  <Shield size={11} />×{hud!.shield}
                </span>
              )}
            </div>
          </div>
        </div>
        {/* center — score */}
        <div className="flex flex-col items-center">
          <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-cyan-200">Score</span>
          <span className="neon-cyan font-display text-xl font-black tabular-nums leading-none sm:text-3xl">{(hud?.score ?? 0).toLocaleString()}</span>
        </div>
        {/* right — coins + sys buttons */}
        <div className="flex items-start justify-end gap-1.5 sm:gap-2">
          <div title="Round coins" className="flex items-center gap-1.5 rounded-md border border-yellow-400/30 bg-yellow-400/10 px-2 py-1.5">
            <Coins size={14} className="text-yellow-300" />
            <span className="font-mono text-xs font-bold tabular-nums text-yellow-200 sm:text-sm">{(hud?.coins ?? 0).toLocaleString()}</span>
          </div>
          <button onClick={togglePause} aria-label="Pause" className="btn-ghost-chip rounded-md p-2">{paused ? <Play size={15} /> : <Pause size={15} />}</button>
          <button onClick={props.onToggleMute} aria-label="Mute" className="btn-ghost-chip rounded-md p-2">{props.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>
        </div>
      </div>

      {/* ══════════ pellet progress + boss ══════════ */}
      <div className="play-progress pointer-events-none absolute inset-x-0 top-14 z-20 flex flex-col items-center gap-1">
        <div className="flex w-52 items-center gap-2 sm:w-72">
          <span className="font-mono text-[11px] uppercase tracking-wider text-slate-300">{hud?.pelletsLeft ?? 0} left</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-cyan-400/20 bg-slate-900/80">
            <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-fuchsia-500 shadow-[0_0_10px_rgba(0,245,212,0.6)] transition-all duration-200" style={{ width: `${pelletsPct}%` }} />
          </div>
          <span className="w-8 text-right font-mono text-[11px] tabular-nums text-cyan-300">{pelletsPct}%</span>
        </div>

        {/* overdrive timer bar */}
        {(hud?.overdrive ?? 0) > 0 && (
          <div className="flex w-52 items-center gap-2 sm:w-72">
            <span className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-wider text-cyan-300"><Flame size={11} />Overdrive</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full border border-cyan-400/40 bg-slate-900/80 shadow-[0_0_12px_rgba(0,245,212,0.35)]">
              <div className="h-full rounded-full bg-gradient-to-r from-cyan-300 via-cyan-400 to-fuchsia-500 transition-all duration-100" style={{ width: `${(hud!.overdrive / Math.max(0.1, hud!.overdriveMax)) * 100}%` }} />
            </div>
            <span className="w-8 text-right font-mono text-[11px] tabular-nums text-cyan-300">{hud!.overdrive.toFixed(1)}s</span>
          </div>
        )}

        {hud?.boss && (
          <div className="boss-meter mt-1 flex w-64 flex-col items-center sm:w-80">
            <span className="font-display text-[10px] font-bold tracking-[0.18em]" style={{ color: hud.boss.color, textShadow: `0 0 12px ${hud.boss.color}88` }}>{hud.boss.name}</span>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-slate-800" role="progressbar" aria-label="Boss health" aria-valuemin={0} aria-valuemax={hud.boss.maxHp} aria-valuenow={hud.boss.hp}>
              <div className="h-full transition-[width]" style={{ width: `${hud.boss.hp / hud.boss.maxHp * 100}%`, background: hud.boss.color }} />
            </div>
            <span className="mt-0.5 font-mono text-[10px] text-slate-300">{hud.boss.hp}/{hud.boss.maxHp} HP / {(hud.overdrive > 0 || hud.powerups.some(p => p.id === 'nova')) ? 'CORE EXPOSED' : 'TAKE A POWER CAPSULE'}</span>
          </div>
        )}

        {/* transient combat chips */}
        <div className="combat-status mt-0.5 flex flex-wrap items-center justify-center gap-1.5">
          {(hud?.combo ?? 0) > 1 && (
            <span className="flex items-center gap-1 rounded-full border border-yellow-400/60 bg-yellow-400/15 px-2 py-0.5 font-mono text-[8px] font-bold tracking-[0.18em] text-yellow-300"><Zap size={10} />CHOMP ×{hud!.combo}</span>
          )}
          {(hud?.scoreMul ?? 1) > 1 && (
            <span className="flex items-center gap-1 rounded-full border border-fuchsia-500/60 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[8px] font-bold tracking-[0.18em] text-fuchsia-300">2× SCORE</span>
          )}
          {hud?.powerups.filter(p => p.id !== 'overdrive').map(p => {
            const Icon = POWERUP_HUD_ICONS[p.id] ?? Zap;
            const pct = (p.remaining / Math.max(0.01, p.total)) * 100;
            return (
              <span key={p.id} className="flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[8px] font-bold tracking-[0.14em]"
                style={{ borderColor: p.color + '88', color: p.color, background: p.color + '14', boxShadow: `0 0 12px ${p.color}33` }}>
                <Icon size={10} />{p.name}
                <span className="inline-block h-1 w-8 overflow-hidden rounded-full bg-slate-800"><span className="block h-full" style={{ width: `${pct}%`, background: p.color }} /></span>
              </span>
            );
          })}
        </div>
      </div>

      {/* ══════════ MAZE CANVAS ══════════ */}
      <div className="playfield relative z-10 flex h-full w-full items-center justify-center" data-boss={Boolean(sectorDef.boss)}>
        <canvas
          ref={canvasRef}
          className="maze-canvas aspect-square h-[min(76vh,94vw)] w-auto max-w-[94vw] rounded-md"
          style={{ touchAction: 'none' }}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onPointerDown={(e) => { if (e.pointerType === 'mouse' && e.button === 0) engineRef.current?.attack(); }}
          aria-label="NEON MAZE playfield"
          aria-description={`Playing as ${hero.name}. ${hero.perkDesc}`}
        />
      </div>

      {/* ══════════ LEFT LOADOUT PANEL (xl) ══════════ */}
      <aside className="game-rail game-loadout">
        <div className="runner-perk">
          <div className="perk-avatar"><RunnerSprite id={runHero} /></div>
          <div>
            <h2 style={{ color: hero.palette.glow }}>{hero.name}</h2>
            <strong>{hero.perkName}</strong>
            {hero.id === 'capymelon' ? (
              <p>{pelletCount % MELON_INTERVAL} / {MELON_INTERVAL} pellets for +{Math.round(MELON_COINS * difficulty.coinMul * sectorDef.rewardMul)} coins</p>
            ) : <p className="perk-desc">{hero.perkDesc}</p>}
          </div>
        </div>
        <h3>Loadout</h3>
        {[
          { icon: Wind, label: 'WEAPON', value: `${PUSHER.name} / LV ${weapon.level}`, tint: '#f72585' },
          { icon: Shirt, label: 'CAPE', value: cape ? cape.name : 'NONE', tint: '#00f5d4' },
          { icon: gadget?.id === 'drone' ? Bot : Zap, label: 'COMPANION', value: gadget ? gadget.name : 'NONE', tint: '#34d399' },
        ].map((row, i) => (
          <div key={i} className="mt-3 flex items-center gap-3">
            <row.icon size={17} style={{ color: row.tint }} />
            <div className="min-w-0">
              <div className="font-mono text-[11px] tracking-widest text-slate-400">{row.label}</div>
              <div className="font-display text-[10px] font-bold tracking-wide text-slate-200">{row.value}</div>
            </div>
          </div>
        ))}
      </aside>

      {/* ══════════ RIGHT OBJECTIVES PANEL (xl) ══════════ */}
      <aside className="game-rail game-commands">
        <h2>{sectorDef.boss?.name ?? 'Purge the grid'}</h2>
        <p>{sectorDef.boss ? `${sectorDef.boss.title}. Take a power capsule to expose the core. Nodes recharge every 13s.` : 'A new maze every level. Collect every data pellet to unlock the next.'}</p>
        <h3>Controls</h3>
        {[
          ['Steer', 'WASD / ARROWS'], ['Dash', 'SPACE / SHIFT'], ['Attack', 'F / J / CLICK'],
          ['Pause', 'ESC / P'], ['Mute', 'M'],
        ].map(([action, keys]) => <div className="flex items-center justify-between py-1" key={action}>{action}<kbd>{keys}</kbd></div>)}
        <h3>Drone classes</h3>
        {[
          ['#ff0054', 'Crimson Stalker'], ['#f72585', 'Pink Interceptor'], ['#00f5d4', 'Cyan Flanker'], ['#fee440', 'Amber Glitcher'], ['#ff7b00', 'Wraith'],
        ].slice(0,sectorDef.ghostKinds.length).map(([c, n]) => (
          <div key={n} className="flex items-center gap-2 py-0.5"><span className="h-2 w-2 rounded-full" style={{ background: c, boxShadow: `0 0 6px ${c}` }} />{n}</div>
        ))}
      </aside>

      {/* ══════════ BOTTOM-RIGHT ACTIONS ══════════ */}
      <div className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2 sm:bottom-5 sm:right-5">
        {/* dash with radial cooldown */}
        <button onClick={() => engineRef.current?.dash()} aria-label="Dash"
          className="relative flex h-16 w-16 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-400/10 text-cyan-300 backdrop-blur-sm transition active:scale-90"
          style={{ background: `conic-gradient(rgba(0,245,212,0.35) ${(hud?.dashReady ?? 1) * 360}deg, rgba(14,16,36,0.6) 0deg)` }}>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0a0b1d]"><Zap size={22} strokeWidth={2.4} /></span>
        </button>
        {/* attack */}
        <button onClick={() => engineRef.current?.attack()} aria-label="Attack"
          title={`${PUSHER.name} / LV ${weapon.level} / ${weapon.pushTiles}-tile push [F / J]`}
          style={{ touchAction: 'manipulation' }}
          className="relative flex h-14 w-14 items-center justify-center rounded-full border border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-300 backdrop-blur-sm transition active:scale-90 dpad">
          <Wind size={22} strokeWidth={2.2} /><span className="absolute bottom-1 font-mono text-[8px]">L{weapon.level}</span>
        </button>
      </div>

      {/* ══════════ MOBILE D-PAD (coarse pointers) ══════════ */}
      <div className="dpad absolute bottom-3 left-3 z-20 flex-col items-center gap-1.5">
        <button className="dpad-btn" onPointerDown={() => setDir('up')} aria-label="Up"><ChevronUp size={30} /></button>
        <div className="flex gap-1.5">
          <button className="dpad-btn" onPointerDown={() => setDir('left')} aria-label="Left"><ChevronLeft size={30} /></button>
          <button className="dpad-btn" onPointerDown={() => setDir('down')} aria-label="Down"><ChevronDown size={30} /></button>
          <button className="dpad-btn" onPointerDown={() => setDir('right')} aria-label="Right"><ChevronRight size={30} /></button>
        </div>
      </div>

      {/* ══════════ PAUSE OVERLAY ══════════ */}
      {paused && !endSummary && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#05060f]/70 backdrop-blur-md fade-in">
          <div className="cyber-panel corner-frame modal-in max-h-[93dvh] w-full max-w-sm overflow-auto rounded-2xl p-6 text-center">
            <div className="mx-auto mb-2 w-20"><RunnerSprite id={hero.id} motion="idle" /></div>
            <h2 className="neon-cyan font-display text-3xl font-black tracking-[0.3em]">PAUSED</h2>
            <p className="mt-2 font-display text-xs font-bold uppercase tracking-widest" style={{ color: hero.palette.glow }}>{hero.name}</p>
            <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.3em] text-slate-500">{sectorDef.sub} · {sectorDef.name}</p>
            <div className="mt-5 flex flex-col gap-2">
              <button onClick={togglePause} className="btn-neon flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-[11px]"><Play size={16} /> RESUME RUN</button>
              <button onClick={() => leaveRun(props.onRetry)} className="btn-ghost-chip flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-[10px]"><RotateCcw size={15} /> RESTART LEVEL</button>
              <button onClick={() => leaveRun(props.onQuit)} className="btn-magenta-chip flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-[10px]"><Home size={15} /> SAVE & EXIT TO MENU</button>
            </div>
            <button onClick={() => leaveRun(props.onSignOut)} className="mx-auto mt-4 flex items-center gap-2 font-mono text-xs text-slate-300 hover:text-cyan-300"><LogOut size={14} />SAVE & SIGN OUT</button>
            <p className="mt-4 flex items-center justify-center gap-1.5 font-mono text-xs text-cyan-200"><CheckCheck size={14} />{props.storageOk ? 'Earned coins & XP saved. Leaving restarts the maze.' : 'Storage unavailable. Keep this tab open.'}</p>
          </div>
        </div>
      )}

      {/* ══════════ END-OF-RUN MODAL ══════════ */}
      {endSummary && (
        <EndRunModal
          summary={endSummary}
          runner={runHero}
          sector={sector}
          difficulty={difficulty}
          onRetry={props.onRetry}
          onNext={props.onNextSector}
          onMenu={props.onQuit}
          onOpenShop={props.onOpenShop}
          storageOk={props.storageOk}
        />
      )}
    </div>
  );
}
