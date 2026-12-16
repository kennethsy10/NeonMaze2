// ─────────────────────────────────────────────────────────────
// NEON MAZE — equipment, runner shop, rankings, and round results.
// plus Victory / Game-Over end-of-run dialogs.
// ─────────────────────────────────────────────────────────────
import { useEffect, useState, type ReactNode } from 'react';
import {
  X, Coins, Lock, Check, Zap, Rocket, Wind, Flame,
  Sparkles, Shield, Bot, HeartPulse, Footprints, Magnet,
  Gauge, Clock, FlaskConical, Shirt, Wrench, Trophy, ChevronRight,
  VolumeX, Volume2, Home, RotateCcw, Skull, ShoppingBag, ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  HEROES, PUSHER, CAPES, GADGETS, POWERUPS, getLevel, formatLevel, powerUpCost,
  heroById, type HeroDef, type HeroId, type CapeId, type GadgetId, type PowerUpId,
} from '../game/data';
import type { DifficultyDef } from '../game/data';
import type { SaveData, RunResult } from '../game/save';
import type { Account } from '../game/auth';
import { playerRankings } from '../game/rankings';
import './rankings.css';
import { sound } from '../game/audio';
import { EquipRunner, RunnerPlatform, runnerColor } from './RunnerStage';
import RunnerSprite from './RunnerSprite';
import './shop.css';
import PusherPanel from './PusherPanel';

export type ArmoryTab = 'weapons' | 'capes' | 'gadgets' | 'upgrades';

/* ═══════════ Shell ═══════════ */
export function ModalShell({ title, icon: Icon, accent, onClose, children, wide }: {
  title: string; icon: LucideIcon; accent: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6" role="dialog" aria-label={title} aria-modal>
      <div className="absolute inset-0 bg-[#05060f]/78 backdrop-blur-md fade-in" onMouseDown={onClose} />
      <div className={`modal-in cyber-panel corner-frame relative flex max-h-[88vh] w-full flex-col ${wide ? 'max-w-4xl' : 'max-w-2xl'} overflow-hidden rounded-xl`}>
        <div className="flex items-center justify-between gap-4 border-b border-cyan-400/15 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-cyan-400/30 bg-cyan-400/10">
              <Icon size={19} style={{ color: accent }} strokeWidth={2.2} />
            </div>
            <h2 className="font-display text-sm font-bold tracking-[0.28em] text-slate-100 sm:text-base">{title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close"
            className="rounded-md border border-slate-700/60 p-2 text-slate-400 transition hover:border-fuchsia-500 hover:text-fuchsia-400">
            <X size={16} />
          </button>
        </div>
        <div className="cyber-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}

/* ═══════════ shared bits ═══════════ */
function CoinsChip({ amount }: { amount: number }) {
  return (
    <div className="flex items-center gap-1.5 rounded-full border border-yellow-400/30 bg-yellow-400/10 px-3 py-1">
      <Coins size={14} className="text-yellow-300" />
      <span className="font-mono text-sm font-bold text-yellow-200">{amount.toLocaleString()}</span>
    </div>
  );
}
export function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-8 font-mono text-xs tracking-widest text-slate-300">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
        <div className="h-full rounded-full" style={{ width: `${value}%`, background: color, boxShadow: `0 0 8px ${color}` }} />
      </div>
    </div>
  );
}

function BuyOrEquipButton({ owned, equipped, cost, affordable, onBuy, onEquip, equipLabel }: {
  owned: boolean; equipped: boolean; cost: number; affordable: boolean;
  onBuy: () => void; onEquip: () => void; equipLabel?: string;
}) {
  if (owned) {
    return (
      <button onClick={onEquip}
        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.18em] transition ${
          equipped ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-300 shadow-[0_0_14px_rgba(0,245,212,0.25)]' : 'border-slate-700 text-slate-300 hover:border-cyan-400 hover:text-cyan-300'
        }`}>
        {equipped ? <><Check size={12} /> EQUIPPED</> : (equipLabel ?? 'EQUIP')}
      </button>
    );
  }
  return (
    <button onClick={onBuy} disabled={!affordable}
      className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.18em] transition ${
        affordable ? 'border-yellow-400/50 bg-yellow-400/10 text-yellow-300 hover:bg-yellow-400/20 hover:shadow-[0_0_16px_rgba(254,228,64,0.3)]' : 'cursor-not-allowed border-slate-800 text-slate-600'
      }`}>
      {affordable ? <Coins size={12} /> : <Lock size={12} />} {cost.toLocaleString()}
    </button>
  );
}

const CAPE_ICONS: Record<CapeId, LucideIcon> = { scarf: Wind, flux: Zap, shadowcloak: Flame, celestial: Sparkles };
const GADGET_ICONS: Record<GadgetId, LucideIcon> = { drone: Bot, jetpack: Rocket, revive: HeartPulse, boots: Footprints, attractor: Magnet };
const POWERUP_ICONS: Record<PowerUpId, LucideIcon> = { sonic: Gauge, aegis: Shield, magnet: Magnet, pulse: Zap, chrono: Clock, aero: Wind, nova: Sparkles };

interface ArmoryProps {
  save: SaveData;
  tab: ArmoryTab;
  onTab: (t: ArmoryTab) => void;
  onChange: (next: SaveData, toast: string) => void;
  onClose: () => void;
}

/* ═══════════ Tab config ═══════════ */
const TABS: { id: ArmoryTab; label: string; icon: LucideIcon }[] = [
  { id: 'weapons', label: PUSHER.name.toUpperCase(), icon: Wind },
  { id: 'capes', label: 'CAPES / TRAILS', icon: Shirt },
  { id: 'gadgets', label: 'COMPANIONS', icon: Bot },
  { id: 'upgrades', label: 'TECH LAB', icon: FlaskConical },
];

export function ArmoryModal({ save, tab, onTab, onChange, onClose }: ArmoryProps) {
  const buy = (kind: 'cape' | 'gadget', id: string, cost: number) => {
    if (save.coins < cost) { sound.denied(); return; }
    const next = { ...save, coins: save.coins - cost };
    if (kind === 'cape') next.ownedCapes = [...next.ownedCapes, id as CapeId];
    if (kind === 'gadget') next.ownedGadgets = [...next.ownedGadgets, id as GadgetId];
    sound.buy();
    onChange(next, 'ITEM ACQUIRED');
  };
  const equip = (kind: 'cape' | 'gadget', id: string | null) => {
    const next = { ...save };
    if (kind === 'cape') next.capeId = id as CapeId | null;
    if (kind === 'gadget') next.gadgetId = id as GadgetId | null;
    sound.uiClick();
    onChange(next, id ? 'LOADOUT UPDATED' : 'ITEM UNEQUIPPED');
  };
  const buyUpgrade = (id: PowerUpId, cost: number, lvl: number) => {
    if (save.coins < cost) { sound.denied(); return; }
    const next = { ...save, coins: save.coins - cost, powerups: { ...save.powerups, [id]: lvl } };
    sound.buy();
    onChange(next, `TECH LAB: ${POWERUPS.find(p => p.id === id)!.name} → LV ${lvl}`);
  };

  return (
    <ModalShell title="ARMORY // TECH LAB" icon={Wrench} accent="#00f5d4" onClose={onClose} wide>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map(t => (
            <button key={t.id} aria-label={t.label} onClick={() => { onTab(t.id); sound.uiClick(); }}
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 font-display text-[9px] font-bold tracking-[0.16em] transition sm:px-3 ${
                tab === t.id ? 'border-cyan-400/70 bg-cyan-400/15 text-cyan-300 shadow-[0_0_16px_rgba(0,245,212,0.25)]' : 'border-slate-800 text-slate-400 hover:border-cyan-400/40 hover:text-cyan-200'
              }`}>
              <t.icon size={13} /><span className="hidden sm:inline">{t.label}</span>
            </button>
          ))}
        </div>
        <CoinsChip amount={save.coins} />
      </div>

      {tab === 'weapons' && <PusherPanel save={save} onChange={onChange} />}

      {/* ── CAPES ── */}
      {tab === 'capes' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-dashed border-slate-800 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 bg-slate-800/40"><X size={18} className="text-slate-500" /></div>
                <div className="font-display text-[10px] font-bold tracking-wider text-slate-300">NO CAPE</div>
              </div>
              <button onClick={() => equip('cape', null)} className={`rounded-md border px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.18em] ${save.capeId === null ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-300' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
                {save.capeId === null ? 'EQUIPPED' : 'UNEQUIP'}
              </button>
            </div>
            <p className="text-[11px] leading-snug text-slate-500">Bare-bones aerodynamics. Stealth through minimalism.</p>
          </div>
          {CAPES.map(c => {
            const Icon = CAPE_ICONS[c.id];
            const owned = save.ownedCapes.includes(c.id);
            const equipped = save.capeId === c.id;
            return (
              <div key={c.id} className={`rounded-lg border p-3 transition ${equipped ? 'border-cyan-400/50 bg-cyan-400/5' : 'border-slate-800 bg-slate-900/40'}`}>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md border border-cyan-400/30 bg-cyan-400/10"><Icon size={19} className="text-cyan-300" /></div>
                    <div className="font-display text-[10px] font-bold tracking-wider text-slate-100">{c.name}</div>
                  </div>
                  <BuyOrEquipButton owned={owned} equipped={equipped} cost={c.cost} affordable={save.coins >= c.cost}
                    onBuy={() => buy('cape', c.id, c.cost)} onEquip={() => equip('cape', c.id)} />
                </div>
                <p className="text-[11px] leading-snug text-slate-400">{c.desc}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* ── GADGETS ── */}
      {tab === 'gadgets' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-dashed border-slate-800 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 bg-slate-800/40"><X size={18} className="text-slate-500" /></div>
                <div className="font-display text-[10px] font-bold tracking-wider text-slate-300">NO COMPANION</div>
              </div>
              <button onClick={() => equip('gadget', null)} className={`rounded-md border px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.18em] ${save.gadgetId === null ? 'border-cyan-400/60 bg-cyan-400/15 text-cyan-300' : 'border-slate-700 text-slate-400 hover:text-slate-200'}`}>
                {save.gadgetId === null ? 'EQUIPPED' : 'UNEQUIP'}
              </button>
            </div>
            <p className="text-[11px] leading-snug text-slate-500">Solo protocol. Nothing whispering in your ear.</p>
          </div>
          {GADGETS.map(g => {
            const Icon = GADGET_ICONS[g.id];
            const owned = save.ownedGadgets.includes(g.id);
            const equipped = save.gadgetId === g.id;
            return (
              <div key={g.id} className={`rounded-lg border p-3 transition ${equipped ? 'border-cyan-400/50 bg-cyan-400/5' : 'border-slate-800 bg-slate-900/40'}`}>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-md border border-emerald-400/30 bg-emerald-400/10"><Icon size={19} className="text-emerald-300" /></div>
                    <div className="font-display text-[10px] font-bold tracking-wider text-slate-100">{g.name}</div>
                  </div>
                  <BuyOrEquipButton owned={owned} equipped={equipped} cost={g.cost} affordable={save.coins >= g.cost}
                    onBuy={() => buy('gadget', g.id, g.cost)} onEquip={() => equip('gadget', g.id)} />
                </div>
                <p className="text-[11px] leading-snug text-slate-400">{g.desc}</p>
              </div>
            );
          })}
        </div>
      )}

      {/* ── UPGRADES (TECH LAB) ── */}
      {tab === 'upgrades' && (
        <div>
          <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.22em] text-slate-500">Field-deployable power modules · spawn periodically inside the maze · raise lab level to boost output</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {POWERUPS.map(p => {
              const Icon = POWERUP_ICONS[p.id];
              const lvl = save.powerups[p.id] ?? 0;
              const nextCost = lvl >= 3 ? null : powerUpCost(p, lvl + 1);
              return (
                <div key={p.id} className={`rounded-lg border p-3 ${lvl > 0 ? 'border-slate-800 bg-slate-900/40' : 'border-slate-800/60 bg-slate-900/20'}`}>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-md border" style={{ borderColor: p.color + '55', background: p.color + '14' }}>
                        <Icon size={19} style={{ color: p.color }} />
                      </div>
                      <div>
                        <div className="font-display text-[10px] font-bold tracking-wider text-slate-100">{p.name}</div>
                        <div className="mt-0.5 flex gap-1">
                          {[1, 2, 3].map(i => (
                            <div key={i} className="h-1.5 w-6 rounded-full" style={{ background: i <= lvl ? p.color : '#1e293b', boxShadow: i <= lvl ? `0 0 6px ${p.color}` : 'none' }} />
                          ))}
                        </div>
                      </div>
                    </div>
                    {nextCost !== null ? (
                      <button onClick={() => buyUpgrade(p.id, nextCost, lvl + 1)} disabled={save.coins < nextCost}
                        className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.18em] transition ${
                          save.coins >= nextCost ? 'border-yellow-400/50 bg-yellow-400/10 text-yellow-300 hover:bg-yellow-400/20' : 'cursor-not-allowed border-slate-800 text-slate-600'
                        }`}>
                        <Coins size={12} />{nextCost.toLocaleString()}
                      </button>
                    ) : (
                      <span className="shrink-0 rounded-md border border-fuchsia-500/40 bg-fuchsia-500/10 px-2.5 py-1.5 font-display text-[9px] font-bold tracking-[0.2em] text-fuchsia-300">MAX LV</span>
                    )}
                  </div>
                  <p className="text-[11px] leading-snug text-slate-400">{p.desc(Math.max(1, lvl))}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </ModalShell>
  );
}

/* ═══════════ Heroes ═══════════ */
export function HeroesModal({ save, initialPreview, onChooseHero, onClose }: {
  save: SaveData;
  initialPreview?: HeroId;
  onChooseHero: (hero: HeroDef) => void;
  onClose: () => void;
}) {
  const [preview, setPreview] = useState(initialPreview ?? save.heroId);
  const selected = heroById(preview);
  return (
    <ModalShell title="CHARACTER SHOP" icon={ShoppingBag} accent="#f72585" onClose={onClose} wide>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="font-mono text-xs uppercase tracking-widest text-slate-300">Runners owned: {save.ownedHeroes.length} / {HEROES.length}</p>
        <CoinsChip amount={save.coins} />
      </div>
      <div className="shop-layout">
        <div className="shop-runners" role="group" aria-label="Characters">
          {HEROES.map(h => (
            <button key={h.id} style={runnerColor(h)} aria-pressed={preview === h.id}
              onClick={() => { setPreview(h.id); sound.uiClick(); }}>
              <RunnerSprite id={h.id} motion={h.id === preview ? 'run' : 'still'} />
              <strong>{h.name}</strong>
              {h.id === save.heroId ? <span className="text-cyan-300"><Check size={12} /> Equipped</span>
                : save.ownedHeroes.includes(h.id) ? <span className="text-slate-300">Owned</span>
                : <span className="text-yellow-200"><Lock size={11} />{h.cost.toLocaleString()}</span>}
            </button>
          ))}
        </div>
        <div className="shop-profile" style={runnerColor(selected)}>
          <RunnerPlatform hero={selected} />
          <div className="shop-description" aria-live="polite">
            <h3>{selected.name}</h3>
            <div className="shop-title">{selected.title}</div>
            <strong>{selected.perkName}</strong>
            <p>{selected.perkDesc}</p>
          </div>
          <div className="shop-stats">
            <StatBar label="SPD" value={selected.stats.speed} color="#00f5d4" />
            <StatBar label="PWR" value={selected.stats.power} color="#f72585" />
            <StatBar label="TEC" value={selected.stats.tech} color="#38bdf8" />
          </div>
          <EquipRunner hero={selected} save={save} onChooseHero={onChooseHero} />
        </div>
      </div>
    </ModalShell>
  );
}

/* Rankings include every locally registered runner, not just the active account's runs. */
export function LeaderboardModal({ accounts, activeId, onClose }: { accounts: Account[]; activeId: string; onClose: () => void }) {
  const [tab, setTab] = useState<'players' | 'history'>('players');
  const ranking = playerRankings(accounts);
  const profile = accounts.find(a => a.id === activeId)!;
  const position = ranking.find(p => p.id === activeId)?.position;
  return (
    <ModalShell title="RUNNER RANKINGS" icon={Trophy} accent="#fee440" onClose={onClose} wide>
      <div className="rankings-heading">
        <div><h3>The Neon-Net leaderboard</h3><p>Players on this device / ranked by best score</p></div>
        <div className="your-rank">Your rank <strong>#{position}</strong></div>
      </div>
      <div className="rankings-tabs" role="tablist" aria-label="Rankings view">
        <button role="tab" aria-selected={tab === 'players'} onClick={() => setTab('players')}>Player rankings</button>
        <button role="tab" aria-selected={tab === 'history'} onClick={() => setTab('history')}>My runs ({profile.save.runs})</button>
      </div>
      {tab === 'players' ? (
        <div className="cyber-scroll overflow-x-auto">
          <table className="rankings-table">
            <thead><tr><th scope="col">Rank</th><th scope="col">Runner</th><th scope="col">Current level</th><th scope="col">Best score</th></tr></thead>
            <tbody>{ranking.map(player => (
              <tr key={player.id} data-you={player.id === activeId}>
                <td><span className={`rank-position place-${player.position}`}>{player.position <= 3 ? <Trophy size={15} /> : '#'}{player.position}</span></td>
                <td><div className="rank-player"><RunnerSprite id={player.hero} /><div><strong>{player.callsign}</strong>{player.id === activeId && <span className="you-label">YOU</span>}<p>Runner rank {player.runnerRank}</p></div></div></td>
                <td><span className="rank-level">LV {formatLevel(player.currentLevel)}</span></td>
                <td className="rank-score">{player.score.toLocaleString()}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : profile.save.scores.length ? (
        <ol className="run-history">
          {profile.save.scores.map(score => <li key={score.runId}>
            <RunnerSprite id={score.hero} />
            <div><strong>{score.score.toLocaleString()}</strong><p>Level {formatLevel(score.sector)} / {score.difficulty} / {score.status === 'victory' ? 'Cleared' : score.status === 'defeat' ? 'Signal lost' : 'Earnings saved'}</p></div>
            <time dateTime={score.date}>{new Date(score.date).toLocaleDateString()}</time>
          </li>)}
        </ol>
      ) : <p className="empty-history">Your best attempts will appear here. Every run counts.</p>}
      <p className="rankings-note"><ShieldCheck size={14} />Progress stays saved after sign-out. These are browser-local rankings, not an online global leaderboard.</p>
    </ModalShell>
  );
}

/* ═══════════ End of run ═══════════ */
export function EndRunModal({ summary, runner, sector, difficulty, onRetry, onNext, onMenu, onOpenShop, storageOk }: {
  summary: RunResult;
  runner: HeroId;
  sector: number;
  difficulty: DifficultyDef;
  onRetry: () => void;
  onNext: () => void;
  onMenu: () => void;
  onOpenShop: () => void;
  storageOk: boolean;
}) {
  const victory = summary.victory;
  const sectorDef = getLevel(sector);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[#05060f]/72 backdrop-blur-[6px] fade-in" />
      <div className="modal-in cyber-panel corner-frame cyber-scroll relative max-h-[93dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-6 text-center">
        <div className="relative mx-auto mb-3 w-20" title={heroById(runner).name}>
          <RunnerSprite id={runner} motion={victory ? 'run' : 'idle'} />
          <span className="absolute -right-1 bottom-0 rounded-full bg-[#080b19] p-1.5">
            {victory ? <Check size={18} className="text-cyan-300" /> : <Skull size={18} className="text-red-400" />}
          </span>
        </div>
        <h2 className={`font-display text-3xl font-black tracking-[0.18em] ${victory ? 'neon-cyan' : 'neon-red'}`}>{victory ? (sectorDef.boss ? 'BOSS DEFEATED' : 'LEVEL CLEAR') : 'SIGNAL LOST'}</h2>
        <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">
          {victory ? `${sectorDef.sub} / ${sectorDef.boss?.name ?? sectorDef.name}` : `Level ${formatLevel(sector)} / your earnings are safe`}
        </p>

        {/* difficulty protocol readout */}
        <div className="mx-auto mt-2 inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[8px] uppercase tracking-[0.24em]"
          style={{ borderColor: difficulty.color + '55', color: difficulty.color, background: difficulty.color + '0f' }}>
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: difficulty.color, boxShadow: `0 0 6px ${difficulty.color}` }} />
          {difficulty.name} // {difficulty.tag} · coin ×{(difficulty.coinMul * sectorDef.rewardMul).toFixed(2)}
        </div>

        {summary.newHighScore && (
          <div className="mx-auto mt-3 inline-flex items-center gap-2 rounded-full border border-yellow-400/50 bg-yellow-400/10 px-4 py-1 font-display text-[10px] font-bold tracking-[0.25em] text-yellow-300">
            <Trophy size={13} /> NEW HIGH SCORE
          </div>
        )}
        {summary.sectorUnlocked && (
          <div className="mx-auto mt-2 inline-flex items-center gap-2 rounded-full border border-cyan-400/50 bg-cyan-400/10 px-4 py-1 font-display text-[10px] font-bold tracking-[0.25em] text-cyan-300">
            <ChevronRight size={13} /> LEVEL {formatLevel(summary.sectorUnlocked)} UNLOCKED
          </div>
        )}
        {summary.levelUps > 0 && (
          <div className="mx-auto mt-2 inline-flex items-center gap-2 rounded-full border border-fuchsia-500/50 bg-fuchsia-500/10 px-4 py-1 font-display text-[10px] font-bold tracking-[0.25em] text-fuchsia-300">
            <Sparkles size={13} /> RUNNER RANK {summary.newLevel}
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { label: 'SCORE', value: summary.score.toLocaleString(), color: '#00f5d4' },
            { label: 'COINS EARNED', value: `+${summary.coinsCollected}`, color: '#fee440' },
            { label: 'XP GAINED', value: `+${summary.xpGained}`, color: '#a78bfa' },
            { label: 'PELLETS', value: String(summary.pelletsEaten), color: '#38bdf8' },
            { label: 'DRONES DOWN', value: String(summary.ghostsEaten), color: '#f72585' },
            { label: 'GEMS', value: String(summary.gemsEaten), color: '#7dd3fc' },
          ].map(s => (
            <div key={s.label} className="rounded-lg border border-slate-800 bg-slate-900/60 px-2 py-2.5">
              <div className="font-display text-base font-extrabold sm:text-lg" style={{ color: s.color, textShadow: `0 0 14px ${s.color}66` }}>{s.value}</div>
              <div className="font-mono text-[8px] tracking-[0.22em] text-slate-500">{s.label}</div>
            </div>
          ))}
        </div>

        <p className={`mt-3 flex items-center justify-center gap-1.5 font-mono text-xs ${storageOk ? 'text-cyan-200' : 'text-rose-300'}`}><ShieldCheck size={14} />{storageOk ? 'Coins, XP and level progress auto-saved' : 'Save failed. Enable site storage, then retry saving.'}</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={onOpenShop} className="btn-magenta-chip col-span-2 flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-[11px]"><ShoppingBag size={15} /> CHARACTER SHOP</button>
          <button onClick={onMenu} className="btn-ghost-chip flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-[10px]"><Home size={15} /> MENU</button>
          <button onClick={onRetry} className="btn-ghost-chip flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-[10px]"><RotateCcw size={15} /> {victory ? 'REPLAY' : 'RETRY'}</button>
          {victory && (
            <button onClick={onNext} className="btn-neon col-span-2 flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-[11px]">LEVEL {formatLevel(sector + 1)} <ChevronRight size={15} /></button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MuteButton({ muted, onToggle, className }: { muted: boolean; onToggle: () => void; className?: string }) {
  return (
    <button onClick={onToggle} aria-label="Toggle sound"
      className={`rounded-md border border-cyan-400/30 bg-cyan-400/5 p-2 text-cyan-300 transition hover:border-cyan-400 hover:shadow-[0_0_14px_rgba(0,245,212,0.35)] ${className ?? ''}`}>
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
    </button>
  );
}
