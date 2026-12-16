import { useId, useRef, useState, type CSSProperties } from 'react';
import { Check, Coins, Lock } from 'lucide-react';
import { HEROES, type HeroDef, type HeroId } from '../game/data';
import { sound } from '../game/audio';
import type { SaveData } from '../game/save';
import type { Facing } from '../game/sprite';
import RunnerSprite from './RunnerSprite';
import './runners.css';

export const runnerColor = (hero: HeroDef) => ({ '--runner': hero.palette.glow } as CSSProperties);

export function EquipRunner({ hero, save, onChooseHero }: {
  hero: HeroDef;
  save: SaveData;
  onChooseHero: (hero: HeroDef) => void;
}) {
  const active = save.heroId === hero.id;
  const owned = save.ownedHeroes.includes(hero.id);
  const locked = !owned && hero.cost > save.coins;
  return (
    <button className="equip-runner" data-active={active} disabled={active || locked} onClick={() => onChooseHero(hero)}>
      {active ? <><Check size={16} /> Equipped</> : owned ? 'Equip' : (
        <>{locked ? <Lock size={15} /> : <Coins size={15} />} Unlock {hero.cost.toLocaleString()}</>
      )}
    </button>
  );
}

function Melon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="pixel-melon" shapeRendering="crispEdges">
      <path fill="#0d9f50" d="M5 0h6v1h2v1h1v1h1v2h1v6h-1v2h-1v1h-1v1h-2v1H5v-1H3v-1H2v-1H1v-2H0V5h1V3h1V2h1V1h2Z" />
      <path fill="#adff60" d="M5 1h6v1h2v1h1v2h1v6h-1v2h-2v1H4v-1H2v-2H1V5h1V3h1V2h2Z" />
      <path fill="#fff89d" d="M5 2h6v1h2v2h1v6h-1v1h-2v1H5v-1H3v-1H2V5h1V3h2Z" />
      <path fill="#ff324f" d="M5 2h6v1h1v1h1v2h1v4h-1v1h-1v1h-2v1H6v-1H4v-1H3V9H2V6h1V4h1V3h1Z" />
      <path fill="#370523" d="M5 5h1v2H5zm5-1h1v2h-1zM8 7h1v2H8zm-4 2h1v1H4zm7-1h1v1h-1zm-2 3h1v1H9z" />
    </svg>
  );
}

function Holopad() {
  const id = useId();
  return (
    <svg className="holo-pad" viewBox="0 0 400 118" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}rim`}>
          <stop stopColor="#10aafa"/><stop stopColor="#61fbff" offset=".24" />
          <stop stopColor="#95afff" offset=".54"/><stop stopColor="#fb47ff" offset=".87"/><stop stopColor="#9d27ff" offset="1" />
        </linearGradient>
        <linearGradient id={`${id}walls`}>
          <stop stopColor="#092e7a"/><stop stopColor="#0a1640" offset=".18" />
          <stop stopColor="#151540" offset=".5"/><stop stopColor="#141034" offset=".76"/><stop stopColor="#5f1671" offset="1" />
        </linearGradient>
        <radialGradient id={`${id}floor`}>
          <stop stopColor="#287194"/><stop stopColor="#122456" offset=".56"/>
          <stop stopColor="#0c113d" offset=".93"/><stop stopColor="#321d68" offset="1" />
        </radialGradient>
      </defs>
      <ellipse cx="200" cy="73" rx="171" ry="34" fill="#070819" />
      <ellipse cx="200" cy="69" rx="167" ry="31" fill="none" stroke={`url(#${id}rim)`} strokeWidth="3" />
      <path d="M18 49v13a182 35 0 0 0 364 0V49Z" fill={`url(#${id}walls)`} stroke="#090821" strokeWidth="3" />
      <path d="M19 58a181 35 0 0 0 362 0" fill="none" stroke={`url(#${id}rim)`} strokeWidth="4" strokeDasharray="37 5 9 4 16 12 46 12 118 12 46 12 16 4 9 5 37" />
      <ellipse cx="200" cy="49" rx="182" ry="35" fill={`url(#${id}floor)`} stroke={`url(#${id}rim)`} strokeWidth="3" />
      <g fill="none" className="projector-lines">
        <ellipse cx="200" cy="49" rx="167" ry="30" stroke="#19e4fe" strokeDasharray="22 12 38 9 3 7" strokeWidth="2" />
        <ellipse cx="200" cy="49" rx="143" ry="24" stroke={`url(#${id}rim)`} strokeWidth="3" />
        <ellipse cx="200" cy="48" rx="132" ry="21" stroke="#07f7ff" strokeWidth="1.5" opacity=".85" />
      </g>
      <ellipse cx="200" cy="47" rx="123" ry="20" fill="var(--runner)" opacity=".22" />
      <ellipse cx="200" cy="47" rx="106" ry="17" fill="none" stroke="var(--runner)" opacity=".8" strokeWidth="1.5" />
    </svg>
  );
}

function StageArrow({ next, action }: { next?: boolean; action: () => void }) {
  return (
    <button type="button" className={`stage-arrow ${next ? 'stage-next' : 'stage-previous'}`} onClick={action}
      aria-label={next ? 'Next runner' : 'Previous runner'}>
      <svg viewBox="0 0 44 58" aria-hidden="true">
        <path d="M31 6H21L3 29l18 23h10L14 29Z" fill="currentColor" />
        <path d="M41 13h-5L23 29l13 16h5L29 29Z" fill="currentColor" opacity=".43" />
      </svg>
    </button>
  );
}

const orientations: Facing[] = ['down', 'right', 'up', 'left'];

function RunnerModel({ hero }: { hero: HeroDef }) {
  const [direction, setDirection] = useState(0);
  const [jog, setJog] = useState(false);
  const running = jog || direction !== 0;
  // CapyMelon's standing portrait is in profile; the others face the camera.
  const rotation = hero.id === 'capymelon' ? 1 : 0;
  const facing = running ? orientations[(direction + rotation) % orientations.length] : 'down';
  return (
    <button type="button" className="runner-model" title="Turn runner" aria-label={`Turn ${hero.name}`}
      onClick={() => { sound.uiClick(); setDirection(i => (i + 1) % orientations.length); }}
      onMouseEnter={() => setJog(true)} onMouseLeave={() => setJog(false)}>
      <RunnerSprite id={hero.id} facing={facing} motion={running ? 'run' : 'idle'} />
    </button>
  );
}

const sparks = [[18,58],[22,34],[31,14],[35,58],[26,77],[72,25],[78,53],[67,68],[80,76],[70,11],[25,50],[63,33]];

export function RunnerPlatform({ hero }: { hero: HeroDef }) {
  return (
    <div className="runner-platform" style={runnerColor(hero)}>
      <div className="pad-light" />
      <Holopad />
      <div className="projection" />
      <div className="runner-shadow" />
      {sparks.map(([x,y],i) => <i key={i} aria-hidden="true" className="pad-spark" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${-0.91 * i}s` }} />)}
      <RunnerModel key={hero.id} hero={hero} />
    </div>
  );
}

interface StageProps {
  hero: HeroDef;
  onSelect: (id: HeroId) => void;
  choices?: HeroDef[];
  label?: string;
}

export function RunnerStage({ hero, onSelect, choices = HEROES, label = 'Runner preview' }: StageProps) {
  const index = choices.indexOf(hero);
  const dragOrigin = useRef<number | null>(null);
  const switchTo = (i: number) => {
    onSelect(choices[(i + choices.length) % choices.length].id);
    sound.uiClick();
  };
  return (
    <section className="runner-stage" aria-label={label} style={runnerColor(hero)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault(); switchTo(index + (e.key === 'ArrowLeft' ? -1 : 1));
        }
      }}>
      <div className="showcase"
        onTouchStart={e => { dragOrigin.current = e.touches[0].clientX; }}
        onTouchEnd={e => {
          const dx = e.changedTouches[0].clientX - (dragOrigin.current ?? e.changedTouches[0].clientX);
          if (Math.abs(dx) > 42) switchTo(index + (dx < 0 ? 1 : -1));
          dragOrigin.current = null;
        }}>
        <StageArrow action={() => switchTo(index - 1)} />
        <RunnerPlatform hero={hero} />
        <StageArrow next action={() => switchTo(index + 1)} />
      </div>
      <div className="runner-plate" aria-live="polite">
        <span className="plate-fin" />
        <h2>{hero.id === 'capymelon' && <Melon />}{hero.name}{hero.id === 'capymelon' && <Melon />}</h2>
        <span className="plate-fin" />
      </div>
      {choices.length === 2 && <p className="starter-caption">Choose your starter</p>}
      <div className={`runner-roster ${choices.length === 2 ? 'starter-roster' : ''}`} role="group" aria-label={label}>
        {choices.map((h, i) => (
          <button key={h.id} type="button" title={h.name} aria-label={h.name} aria-pressed={h.id === hero.id}
            onClick={() => switchTo(i)} style={runnerColor(h)}>
            <span><RunnerSprite id={h.id} />{choices.length === 2 && h.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}