import { useEffect, useRef, useState } from 'react';
import MainMenu from './components/MainMenu';
import GameScreen from './components/GameScreen';
import { AuthScreens, type AuthCallbackResult } from './components/AuthScreens';
import { ArmoryModal, HeroesModal, LeaderboardModal, type ArmoryTab } from './components/Modals';
import { DEFAULT_SAVE, applyRunProgress, type SaveData, type RunProgress, type RunResult, type DifficultyId } from './game/save';
import {
  loadAccounts, persistAccountSave, loginAccount, registerAccount,
  getSessionAccountId, setSession, clearSession, type Account,
} from './game/auth';
import type { HeroDef, HeroId } from './game/data';
import { sound } from './game/audio';

type ModalState = { kind: 'armory'; tab: ArmoryTab } | { kind: 'heroes'; preview?: HeroId } | { kind: 'leaderboard' } | null;
function useHash() {
  const [hash, setHash] = useState(() => window.location.hash || (window.location.pathname === '/register' ? '#/register' : '#/login'));
  useEffect(() => {
    const onHash = () => setHash(window.location.hash || '#/login');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return hash;
}

export default function App() {
  const hash = useHash();
  const [accounts, setAccounts] = useState(() => loadAccounts());
  const [accountId, setAccountId] = useState<string | null>(() => getSessionAccountId());
  const account = accounts.find(a => a.id === accountId) ?? null;
  const save = account?.save ?? DEFAULT_SAVE;
  const [screen, setScreen] = useState<'menu' | 'game'>('menu');
  const [sector, setSector] = useState(save.selectedLevel);
  const [entryMute, setEntryMute] = useState<boolean | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [runKey, setRunKey] = useState(0);
  const [endSummary, setEndSummary] = useState<RunResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [storageOk, setStorageOk] = useState(true);
  const accountsRef = useRef(accounts);
  const accountIdRef = useRef(accountId);
  const saveRef = useRef(save);
  const muted = account?.save.muted ?? entryMute ?? false;

  // Commit synchronously, not inside a React state updater: logout/unload can happen before another render.
  const applySave = (next: SaveData, message?: string) => {
    const id = accountIdRef.current;
    if (!id) return false;
    const stamp = { ...next, savedAt: Date.now() };
    const { accounts: updated, ok } = persistAccountSave(id, stamp, accountsRef.current);
    saveRef.current = stamp;
    accountsRef.current = updated;
    setAccounts(updated);
    setStorageOk(ok);
    if (message) setToast(message);
    return ok;
  };
  const flushProfile = useRef<() => boolean>(() => true);
  flushProfile.current = () => applySave(saveRef.current);
  useEffect(() => {
    const flush = () => { if (accountIdRef.current) flushProfile.current(); };
    window.addEventListener('pagehide', flush);
    const refresh = () => {
      const fresh = loadAccounts();
      if (screen === 'game') return;
      accountsRef.current = fresh; setAccounts(fresh);
      const current = fresh.find(a => a.id === accountIdRef.current);
      if (current) saveRef.current = current.save;
    };
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('storage', refresh); };
  }, [screen]);
  useEffect(() => {
    if (!account && !['#/login', '#/register'].includes(hash)) window.location.hash = '#/login';
    else if (account && ['#/login', '#/register'].includes(hash)) window.location.hash = '#/menu';
  }, [Boolean(account), hash]);
  useEffect(() => { sound.setMuted(muted); }, [muted]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const enterMenu = (runner: Account, remember: boolean) => {
    const profile = { ...runner.save, muted: entryMute ?? runner.save.muted };
    accountIdRef.current = runner.id;
    accountsRef.current = loadAccounts();
    saveRef.current = profile;
    setAccountId(runner.id);
    applySave(profile);
    setSector(profile.selectedLevel);
    setScreen('menu'); setModal(null); setEndSummary(null);
    setSession(runner.id, remember);
    sound.setMuted(profile.muted); setEntryMute(null);
    window.location.hash = '#/menu';
  };
  const handleLogin = (identifier: string, password: string, remember: boolean): AuthCallbackResult => {
    const result = loginAccount(identifier, password);
    if (!result.ok) return result;
    enterMenu(result.account, remember);
    setToast(`WELCOME BACK, ${result.account.callsign.toUpperCase()}`); sound.buy();
    return { ok: true };
  };
  const handleRegister = (callsign: string, email: string, password: string, starter: HeroId): AuthCallbackResult => {
    const result = registerAccount(callsign, email, password, starter);
    if (!result.ok) return result;
    enterMenu(result.account, true);
    setToast('RUNNER ID SAVED / +200 COINS'); sound.levelClear();
    return { ok: true };
  };
  const handleLogout = () => {
    if (!applySave(saveRef.current)) {
      setToast('COULD NOT SAVE. ENABLE BROWSER STORAGE AND TRY AGAIN.'); return;
    }
    sound.uiClick(); clearSession();
    accountIdRef.current = null; saveRef.current = DEFAULT_SAVE;
    setAccountId(null); setScreen('menu'); setModal(null); setEndSummary(null);
    window.location.hash = '#/login';
    setToast('SIGNED OUT / YOUR PROGRESS IS SAVED');
  };
  const handleToggleMute = () => {
    sound.ensure(); sound.setMuted(!muted);
    if (account) applySave({ ...saveRef.current, muted: !muted });
    else setEntryMute(!muted);
  };
  const selectLevel = (number: number) => {
    const selectedLevel = Math.max(1, Math.min(saveRef.current.currentLevel, Math.floor(number)));
    setSector(selectedLevel);
    applySave({ ...saveRef.current, selectedLevel });
  };
  const handleSelectDifficulty = (difficulty: DifficultyId) => {
    sound.uiClick(); applySave({ ...saveRef.current, difficulty });
  };
  const handleChooseHero = (hero: HeroDef) => {
    const s = saveRef.current;
    if (s.heroId === hero.id) return;
    const owned = s.ownedHeroes.includes(hero.id);
    if (!owned && s.coins < hero.cost) { setToast('INSUFFICIENT CREDITS'); sound.denied(); return; }
    if (owned) sound.uiClick(); else sound.buy();
    applySave({ ...s, heroId: hero.id, coins: owned ? s.coins : s.coins - hero.cost,
      ownedHeroes: owned ? s.ownedHeroes : [...s.ownedHeroes, hero.id] }, `${hero.name} EQUIPPED`);
  };
  const handleRunProgress = (payload: RunProgress) => {
    if (accountIdRef.current) applySave(applyRunProgress(saveRef.current, payload).save);
  };
  const handleRunComplete = (payload: RunProgress) => {
    const updated = applyRunProgress(saveRef.current, payload);
    applySave(updated.save); setEndSummary(updated.result);
  };
  const handleRetry = () => { sound.uiClick(); setEndSummary(null); setRunKey(k => k + 1); };
  const handleNextSector = () => {
    sound.uiClick(); selectLevel(sector + 1); setEndSummary(null); setRunKey(k => k + 1);
  };
  const handleQuit = () => {
    sound.uiClick(); setEndSummary(null); setScreen('menu'); setSector(saveRef.current.selectedLevel);
  };
  const toastNode = toast && (
    <div role="status" key={toast} className="toast-pop pointer-events-none fixed left-1/2 top-4 z-[60] w-max max-w-[92vw] -translate-x-1/2 rounded-md border border-cyan-400/40 bg-[#0c0d20]/95 px-4 py-2 text-center font-mono text-[11px] uppercase tracking-[0.12em] text-cyan-300 shadow-[0_0_26px_rgba(0,245,212,0.28)]">{toast}</div>
  );

  if (!account) return (
    <div className="h-dvh w-full overflow-hidden bg-[#090a15]">
      <AuthScreens register={hash === '#/register'} onLogin={handleLogin} onRegister={handleRegister} muted={muted} onToggleMute={handleToggleMute} />
      {toastNode}
    </div>
  );
  return (
    <div className="h-dvh w-full overflow-hidden bg-[#090a15]">
      {!storageOk && <div role="alert" className="fixed inset-x-0 bottom-0 z-[70] bg-rose-950 px-4 py-2 text-center font-mono text-xs text-rose-100">Autosave unavailable. Enable site storage before closing or signing out. <button className="ml-2 underline underline-offset-2" onClick={() => applySave(saveRef.current)}>Retry save</button></div>}
      {screen === 'menu' ? (
        <MainMenu save={save} callsign={account.callsign} selectedSector={sector} onSelectSector={selectLevel}
          onSelectDifficulty={handleSelectDifficulty} onPlay={() => { sound.ensure(); sound.uiClick(); setEndSummary(null); setScreen('game'); }}
          onLogout={handleLogout} onOpenHeroes={preview => setModal({ kind: 'heroes', preview })}
          onOpenArmory={tab => setModal({ kind: 'armory', tab })} onOpenLeaderboard={() => setModal({ kind: 'leaderboard' })}
          onToggleMute={handleToggleMute} onChooseHero={handleChooseHero} storageOk={storageOk} />
      ) : (
        <GameScreen key={`${account.id}-${sector}-${runKey}`} save={save} sector={sector} muted={muted}
          endSummary={endSummary} onRunComplete={handleRunComplete} onProgress={handleRunProgress}
          onToggleMute={handleToggleMute} onQuit={handleQuit} onRetry={handleRetry} onNextSector={handleNextSector}
          onSignOut={handleLogout} onOpenShop={() => setModal({ kind: 'heroes' })} storageOk={storageOk} />
      )}
      {modal?.kind === 'armory' && <ArmoryModal save={save} tab={modal.tab} onTab={tab => setModal({ kind: 'armory', tab })} onChange={applySave} onClose={() => setModal(null)} />}
      {modal?.kind === 'heroes' && <HeroesModal save={save} initialPreview={modal.preview} onChooseHero={handleChooseHero} onClose={() => setModal(null)} />}
      {modal?.kind === 'leaderboard' && <LeaderboardModal accounts={accounts} activeId={account.id} onClose={() => setModal(null)} />}
      {toastNode}
    </div>
  );
}
