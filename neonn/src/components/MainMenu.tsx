import { useEffect, useState } from 'react';
import {
  Check, CheckCheck, ChevronLeft, ChevronRight, Coins, FlaskConical, Gamepad2, ListOrdered, Lock, LogOut,
  Play, ShoppingBag, Skull, Swords, Trophy, Infinity as InfinityIcon,
} from 'lucide-react';
import { MuteButton, type ArmoryTab } from './Modals';
import { ArcadeBackdrop, NeonLogo } from './ArcadeScene';
import { EquipRunner, RunnerStage, runnerColor } from './RunnerStage';
import RunnerSprite from './RunnerSprite';
import { getLevel, formatLevel, isBossLevel, nextBossLevel, DIFFICULTIES, xpForLevel, fmt, heroById, type HeroDef, type HeroId } from '../game/data';
import type { SaveData, DifficultyId } from '../game/save';
import { sound } from '../game/audio';
import './menu.css';

interface MenuProps {
  save: SaveData;
  callsign: string;
  selectedSector: number;
  onSelectSector: (n: number) => void;
  onSelectDifficulty: (d: DifficultyId) => void;
  onPlay: () => void;
  onLogout: () => void;
  onOpenHeroes: (preview: HeroId) => void;
  onOpenArmory: (tab: ArmoryTab) => void;
  onOpenLeaderboard: () => void;
  onToggleMute: () => void;
  onChooseHero: (hero: HeroDef) => void;
  storageOk: boolean;
}

export default function MainMenu(props: MenuProps) {
  const { save, selectedSector } = props;
  const [preview, setPreview] = useState(save.heroId);
  const [page, setPage] = useState(Math.floor((selectedSector - 1) / 5));
  const [jump, setJump] = useState('');
  useEffect(() => setPreview(save.heroId), [save.heroId]);
  useEffect(() => setPage(Math.floor((selectedSector - 1) / 5)), [selectedSector]);
  const hero = heroById(preview);
  const xpNeed = xpForLevel(save.level);
  const sector = getLevel(selectedSector);
  const difficulty = DIFFICULTIES.find(d => d.id === save.difficulty)!;
  const reward = Math.round(sector.reward * sector.rewardMul * difficulty.coinMul * (save.heroId === 'ronin' ? 1.25 : 1));
  const levels = Array.from({ length: 5 }, (_, index) => getLevel(page * 5 + index + 1));

  return (
    <div className="campaign">
      <ArcadeBackdrop />
      <div className="campaign-scroll cyber-scroll">
        <header className="campaign-header flex items-center justify-between gap-3">
          <div className="runner-profile flex min-w-0 items-center gap-3">
            <RunnerSprite id={save.heroId} />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="truncate font-display text-sm font-extrabold">{props.callsign}</span>
                <span className="shrink-0 text-cyan-300" title="Current campaign level">LV {formatLevel(save.currentLevel)}</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <progress value={save.xp} max={xpNeed} aria-label="Runner XP" />
                <span className="text-[10px] text-slate-300 sm:text-xs">RANK {save.level}</span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3 sm:gap-6">
            <span className="flex items-center gap-1 text-base text-yellow-300 sm:gap-2" title="Coin balance"><Coins size={18} />{fmt(save.coins)}</span>
            <span className="hidden items-center gap-2 text-base text-fuchsia-300 sm:flex" title="High score"><Trophy size={17} />{fmt(save.highScore)}</span>
            <MuteButton muted={save.muted} onToggle={props.onToggleMute} />
            <button onClick={props.onLogout} aria-label="Log out" title="Log out" className="flex items-center gap-2 p-1 text-slate-300 hover:text-pink-400">
              <LogOut size={16} /><span className="hidden sm:inline">LOGOUT</span>
            </button>
          </div>
        </header>
        <main className="campaign-main">
          <NeonLogo />
          <section className="menu-stage" style={runnerColor(hero)} aria-label="Runner loadout">
            <RunnerStage hero={hero} onSelect={setPreview} />
            <div className="signature"><strong>{hero.perkName}</strong> {hero.perkDesc}</div>
            <div className="roster-actions">
              <button className="shop-link" onClick={() => { props.onOpenHeroes(preview); sound.uiClick(); }}>
                <ShoppingBag size={16} />Character Shop
              </button>
              <EquipRunner hero={hero} save={save} onChooseHero={props.onChooseHero} />
            </div>
          </section>
          <div className="launch-controls">
            <section aria-label="Campaign levels">
              <div className="launch-label">
                <h2 className="flex items-center gap-2"><InfinityIcon size={16} className="text-cyan-300" />Endless levels</h2>
                <span className="level-page">
                  <button aria-label="Previous five levels" disabled={page === 0} onClick={() => setPage(p => p - 1)}><ChevronLeft size={16} /></button>
                  {formatLevel(page * 5 + 1)} - {formatLevel(page * 5 + 5)}
                  <button aria-label="Next five levels" disabled={(page + 1) * 5 >= save.currentLevel} onClick={() => setPage(p => p + 1)}><ChevronRight size={16} /></button>
                </span>
              </div>
              <div className="level-pick">
                {levels.map(s => {
                  const locked = s.id > save.currentLevel;
                  return (
                    <button key={s.id} disabled={locked} aria-pressed={s.id === selectedSector}
                      data-boss={Boolean(s.boss)}
                      aria-label={`Level ${s.id}${s.boss ? ' boss' : ''}${locked ? ' locked' : ` ${s.name}`}`} title={s.boss ? s.boss.name : s.name}
                      onClick={() => { props.onSelectSector(s.id); sound.uiClick(); }}>
                      {formatLevel(s.id)} {s.boss ? <Skull size={15} /> : locked ? <Lock size={13} /> : save.completed.includes(s.id) && <Check size={14} />}
                    </button>
                  );
                })}
              </div>
              <div className="level-info flex justify-between gap-2">
                <strong style={{ color: sector.accent }}>{sector.boss?.name ?? sector.name}</strong>
                <span className="flex items-center gap-1 text-yellow-300"><Coins size={14} />+{reward} clear bonus</span>
              </div>
              <div className="level-support">
                <span className="flex items-center gap-1.5"><Skull size={13} />{isBossLevel(selectedSector) ? 'Boss encounter' : `Next boss: level ${formatLevel(nextBossLevel(selectedSector))}`}</span>
                {save.currentLevel > 5 && <form onSubmit={e => {
                  e.preventDefault(); const n = Number(jump);
                  if (Number.isSafeInteger(n) && n >= 1 && n <= save.currentLevel) { props.onSelectSector(n); setJump(''); }
                }}><input type="number" aria-label="Jump to unlocked level" min="1" max={save.currentLevel} placeholder="Level #" value={jump} onChange={e => setJump(e.target.value)} /><button type="submit">Go</button></form>}
                <button onClick={() => props.onSelectSector(save.currentLevel)} title="Return to your highest unlocked level">Latest: {formatLevel(save.currentLevel)}</button>
              </div>
            </section>

            <section aria-label="Difficulty">
              <div className="launch-label"><h2>Difficulty</h2><span>{difficulty.hearts} lives</span></div>
              <div className="difficulty-pick">
                {DIFFICULTIES.map(d => (
                  <button key={d.id} onClick={() => props.onSelectDifficulty(d.id)} title={d.desc}
                    style={save.difficulty === d.id ? { color: d.color, borderColor: d.color } : undefined}
                    aria-pressed={save.difficulty === d.id}>
                    {d.name}<span>{d.tag} / {d.coinMul.toFixed(1)}x</span>
                  </button>
                ))}
              </div>
            </section>

            <button onClick={props.onPlay} className="access-action w-full"><Play size={20} fill="currentColor" /> {selectedSector === save.currentLevel && selectedSector > 1 ? 'Continue' : 'Play'} level {formatLevel(selectedSector)}</button>
            <nav className="quick-access" aria-label="Equipment and scores">
              {[
                { label: 'Armory', Icon: Swords, action: () => props.onOpenArmory('weapons') },
                { label: 'Tech Lab', Icon: FlaskConical, action: () => props.onOpenArmory('upgrades') },
                { label: 'Rankings', Icon: ListOrdered, action: props.onOpenLeaderboard },
              ].map(({ label, Icon, action }) => (
                <button key={label} onClick={() => { sound.uiClick(); action(); }}><Icon size={15} />{label}</button>
              ))}
            </nav>
            <p className="save-indicator" role="status" title={save.savedAt ? `Last saved: ${new Date(save.savedAt).toLocaleString()}` : 'Stored on this browser'}>
              <CheckCheck size={14} />{props.storageOk ? 'Progress auto-saved on this device' : 'Storage unavailable / progress not saved'}
            </p>
          </div>
        </main>
        <footer className="campaign-hint hidden items-center justify-center gap-3 sm:flex">
          <Gamepad2 size={17} /> WASD / arrows to steer <i /> Space to dash <i /> F to attack
        </footer>
      </div>
    </div>
  );
}