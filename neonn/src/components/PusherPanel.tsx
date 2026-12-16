import { Check, Coins, Wind } from 'lucide-react';
import { PUSHER, PUSHER_TIERS, pusherTier } from '../game/data';
import { upgradePusher } from '../game/pusher';
import type { SaveData } from '../game/save';
import { sound } from '../game/audio';

export default function PusherPanel({ save, onChange }: {
  save: SaveData;
  onChange: (next: SaveData, message: string) => void;
}) {
  const current = pusherTier(save.pusherLevel);
  const next = PUSHER_TIERS.find(tier => tier.level === current.level + 1);
  const affordable = Boolean(next && save.coins >= next.cost);
  const upgrade = () => {
    const upgraded = upgradePusher(save);
    if (!upgraded) return;
    sound.buy();
    onChange(upgraded, `${PUSHER.name} UPGRADED / LEVEL ${upgraded.pusherLevel}`);
  };
  return (
    <section className="mx-auto max-w-2xl rounded-lg border border-cyan-400/30 bg-cyan-400/5 p-4 sm:p-6"
      aria-label={`${PUSHER.name} weapon`} data-pusher-level={current.level}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-lg border border-cyan-400/40 bg-cyan-400/10 p-3 text-cyan-300"><Wind size={27} /></div>
          <div>
            <h3 className="font-display text-xl font-black uppercase tracking-wider text-cyan-200">{PUSHER.name}</h3>
            <p className="mt-1 font-mono text-xs uppercase tracking-widest text-slate-300">Level {current.level} / {PUSHER_TIERS.length}</p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-cyan-300"><Check size={15} />Equipped</span>
      </div>
      <p className="mt-5 text-base leading-snug text-slate-200">{PUSHER.desc}</p>
      <div className="my-6 grid grid-cols-5 gap-2" aria-label="Push-strength upgrades">
        {PUSHER_TIERS.map(tier => (
          <div key={tier.level} className={`text-center ${tier.level <= current.level ? 'text-cyan-200' : 'text-slate-400'}`}>
            <div className={`mb-2 h-2 rounded-sm ${tier.level <= current.level ? 'bg-cyan-300 shadow-[0_0_10px_#00f5d455]' : 'bg-slate-700'}`} />
            <div className="font-display text-sm font-bold">{tier.pushTiles}</div>
            <div className="mt-0.5 font-mono text-[10px] uppercase tracking-wider">tiles</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-cyan-400/20 pt-5">
        <div aria-live="polite">
          <p className="font-mono text-sm text-cyan-200">Current push: <strong>{current.pushTiles} tiles</strong></p>
          {next && <p className="mt-1 text-sm text-slate-300">Next upgrade: {next.pushTiles}-tile push</p>}
        </div>
        {next ? (
          <button onClick={upgrade} disabled={!affordable}
            aria-label={`Upgrade ${PUSHER.name} to level ${next.level} for ${next.cost} coins`}
            className="flex min-h-11 items-center justify-center gap-2 rounded-md border border-cyan-400/60 bg-cyan-400/15 px-4 py-3 font-display text-[11px] font-bold uppercase tracking-wider text-cyan-200 transition hover:bg-cyan-400/25 disabled:cursor-not-allowed disabled:border-slate-700 disabled:bg-slate-800/50 disabled:text-slate-400">
            Upgrade to Lv {next.level}<Coins size={14} className={affordable ? 'text-yellow-200' : ''} />{next.cost}
          </button>
        ) : <span className="rounded-md border border-cyan-400/40 bg-cyan-400/10 px-4 py-3 font-display text-xs font-bold uppercase tracking-wider text-cyan-200">Maximum strength</span>}
      </div>
      {next && !affordable && <p className="mt-3 font-mono text-xs text-yellow-200">Earn {next.cost - save.coins} more coins to upgrade.</p>}
      <p className="mt-5 text-sm leading-snug text-slate-400">F / J / click to push. Walls and closed gates block recoil. Power-capsule chomping and boss rules remain unchanged.</p>
    </section>
  );
}