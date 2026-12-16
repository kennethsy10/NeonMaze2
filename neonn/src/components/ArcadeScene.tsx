import { useId } from 'react';
import './arcade.css';

export function ArcadeBackdrop() {
  return (
    <div className="arcade-landscape" aria-hidden="true">
      <div className="arcade-sky">
        <i className="meteor meteor-a" /><i className="meteor meteor-b" />
      </div>
      <div className="grid-floor"><div /></div>
      <div className="landscape-shading" />
    </div>
  );
}

export function NeonLogo() {
  const id = useId();
  return (
    <div className="neon-logo" role="img" aria-label="Neon Maze: Cyber Pac-Protocol">
      <svg viewBox="0 0 752 104" aria-hidden="true" fillRule="evenodd">
        <defs>
          <linearGradient id={`${id}cyan`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#edffff" /><stop offset=".09" stopColor="#65ffff" />
            <stop offset=".46" stopColor="#09f6fa" /><stop offset=".49" stopColor="#00d5f5" />
            <stop offset=".95" stopColor="#00adff" /><stop offset="1" stopColor="#84fbff" />
          </linearGradient>
          <linearGradient id={`${id}pink`} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#fff0ff" /><stop offset=".09" stopColor="#ff91db" />
            <stop offset=".46" stopColor="#ff4abd" /><stop offset=".49" stopColor="#ff18a0" />
            <stop offset=".95" stopColor="#ff0869" /><stop offset="1" stopColor="#ff8ebc" />
          </linearGradient>
          <g id={`${id}neon`}>
            <path d="M0 82V0H22L56 46V0H78V82H56L22 36V82Z" />
            <path d="M87 82V0H161L157 18H110V31H153V49H110V64H160V82Z" />
            <path d="M169 13L182 0H236L249 13V69L236 82H182L169 69ZM192 22V60L196 64H222L226 60V22L222 18H196Z" />
            <path d="M258 82V0H280L314 46V0H336V82H314L280 36V82Z" />
          </g>
          <g id={`${id}maze`}>
            <path d="M365 82V0H392L412 33L432 0H459V82H437V32L414 69H410L387 32V82Z" />
            <path d="M468 82V14L482 0H535L548 14V82H525V54H491V82ZM491 22V36H525V22L521 18H495Z" />
            <path d="M557 0H631V18L587 64H631V82H554V64L599 18H557Z" />
            <path d="M640 82V0H713L710 18H663V31H704V49H663V64H713V82Z" />
          </g>
        </defs>
        <g transform="translate(29 4) skewX(-12)" strokeLinejoin="round">
          <g stroke="#0d0627" strokeWidth="8" fill="#0d0627">
            <use href={`#${id}neon`} y="8" /><use href={`#${id}maze`} y="8" />
            <use href={`#${id}neon`} /><use href={`#${id}maze`} />
          </g>
          <use href={`#${id}neon`} y="8" fill="#163a96" stroke="#1878ec" />
          <use href={`#${id}maze`} y="8" fill="#860869" stroke="#ca13a8" />
          <use href={`#${id}neon`} fill={`url(#${id}cyan)`} stroke="#52eeff" />
          <use href={`#${id}maze`} fill={`url(#${id}pink)`} stroke="#ff69b9" />
          <path fill="#ecffff" d="M0 0H78V2H0ZM87 0H161V2H87ZM182 0H236L238 2H180ZM258 0H336V2H258Z" />
          <path fill="#fff3ff" d="M365 0H392L393 2H365ZM432 0H459V2H431ZM482 0H535L537 2H480ZM557 0H631V2H557ZM640 0H713V2H640Z" />
        </g>
      </svg>
      <div className="logo-caption"><i />Cyber Pac-Protocol<i /></div>
    </div>
  );
}

export function ArcadeMark() {
  return (
    <svg viewBox="0 0 24 20" fill="currentColor" width="31" aria-hidden="true" shapeRendering="crispEdges">
      <path d="M5 1h2v2H5zm12 0h2v2h-2zM7 3h2v2H7zm8 0h2v2h-2zM5 5h14v2h2v2h2v7h-3v-4h-1v4H5v-4H4v4H1V9h2V7h2zm0 11v2H2v2h5v-4zm14 0h-2v4h5v-2h-3z" />
      <path fill="#130b2e" d="M6 9h4v3H6zm8 0h4v3h-4z" />
    </svg>
  );
}