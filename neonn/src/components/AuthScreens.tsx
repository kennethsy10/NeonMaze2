import { useState, type FormEvent } from 'react';
import {
  AlertCircle, ArrowRight, ChevronsRight, Eye, EyeOff, LockKeyhole, Mail,
  ShieldCheck, Terminal, User, Volume2, VolumeX, type LucideIcon,
} from 'lucide-react';
import { CALLSIGN_RE, EMAIL_RE } from '../game/auth';
import { HEROES, STARTERS, heroById, type HeroId } from '../game/data';
import { sound } from '../game/audio';
import { ArcadeBackdrop, ArcadeMark, NeonLogo } from './ArcadeScene';
import { RunnerStage } from './RunnerStage';
import './auth.css';

export interface AuthCallbackResult { ok: boolean; error?: string; field?: 'callsign' | 'email' | 'password' }
interface AuthProps {
  register: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLogin: (identifier: string, password: string, remember: boolean) => AuthCallbackResult;
  onRegister: (callsign: string, email: string, password: string, starter: HeroId) => AuthCallbackResult;
}

export function AuthScreens({ register, onLogin, onRegister, muted, onToggleMute }: AuthProps) {
  const [featured, setFeatured] = useState<HeroId>('capymelon');
  const choices = register ? STARTERS : HEROES;
  const runner = choices.find(item => item.id === featured) ?? STARTERS[0];

  return (
    <div className="auth-view">
      <ArcadeBackdrop />
      <div className="auth-scroll cyber-scroll">
        <header className="auth-header flex items-center justify-between">
          <div className="system-mark flex items-center">
            <ArcadeMark />
            <span>Neon-Net</span><i />Online
          </div>
          <button className="audio-switch flex items-center gap-2" type="button" onClick={onToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'} aria-pressed={!muted}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />} Sound {muted ? 'Off' : 'On'}
          </button>
        </header>
        <main className="auth-layout">
          <div className="lobby">
            <NeonLogo />
            <RunnerStage hero={runner} onSelect={setFeatured} choices={choices} label={register ? 'Starter runner' : 'Runner preview'} />
          </div>
          <div className="access-shell">
            <div className="access-panel">
              <div className="terminal-line"><Terminal size={18} strokeWidth={2.6} /> Auth terminal<i /></div>
              {register
                ? <RegisterPage onRegister={onRegister} starter={runner.id} />
                : <LoginPage onLogin={onLogin} />}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

interface FieldProps {
  id: string;
  label: string;
  icon: LucideIcon;
  autoComplete: string;
  value: string;
  onInput: (value: string) => void;
  placeholder: string;
  error?: string;
  maxLength?: number;
}

function Field({ id, label, icon: Icon, autoComplete, value, onInput, placeholder, error, maxLength }: FieldProps) {
  const [visible, setVisible] = useState(false);
  const secret = autoComplete.endsWith('password');
  return (
    <div className="terminal-field">
      <label htmlFor={id}>{label}</label>
      <div className="input-line" data-error={Boolean(error)}>
        <Icon size={18} aria-hidden="true" />
        <input id={id} type={secret && !visible ? 'password' : autoComplete === 'email' ? 'email' : 'text'}
          autoComplete={autoComplete} placeholder={placeholder} maxLength={maxLength} required spellCheck={false}
          value={value} onChange={event => onInput(event.target.value)} aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined} />
        {secret && <button type="button" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`} onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="form-error"><AlertCircle size={14} /> {error}</p>}
    </div>
  );
}

function LoginPage({ onLogin }: Pick<AuthProps, 'onLogin'>) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    sound.ensure();
    if (!identifier.trim() || !password) return sound.denied();
    const result = onLogin(identifier, password, remember);
    if (!result.ok) {
      setError(result.error || 'Access denied.');
      sound.denied();
    }
  };
  return (
    <>
      <h1>Runner <span>Login</span></h1>
      <form onSubmit={submit} noValidate>
        <Field id="login-id" label="Username / Email" icon={User} value={identifier} autoComplete="username"
          placeholder="Enter username or email" onInput={v => { setIdentifier(v); setError(''); }}
          error={submitted && !identifier.trim() ? 'Enter your callsign or email.' : ''} />
        <Field id="login-pass" label="Password" icon={LockKeyhole} value={password} autoComplete="current-password"
          placeholder="Enter password" onInput={v => { setPassword(v); setError(''); }}
          error={submitted && !password ? 'Enter your password.' : ''} />
        <button className="remember flex w-fit items-center gap-3" type="button" role="switch" aria-checked={remember} onClick={() => setRemember(!remember)}>
          <i />Remember me
        </button>
        {error && <p role="alert" className="form-error"><AlertCircle size={15} />{error}</p>}
        <button type="submit" className="access-action">Jack In <ChevronsRight size={22} strokeWidth={3} /></button>
      </form>
      <div className="access-footer">
        <p>New to the grid?</p>
        <a href="#/register" onClick={() => sound.uiClick()}>Create new runner ID <ArrowRight size={17} /></a>
      </div>
    </>
  );
}

type Registration = { callsign: string; email: string; password: string; confirm: string };
type Errors = Partial<Registration>;

function RegisterPage({ onRegister, starter }: Pick<AuthProps, 'onRegister'> & { starter: HeroId }) {
  const [fields, setFields] = useState<Registration>({ callsign: '', email: '', password: '', confirm: '' });
  const [errors, setErrors] = useState<Errors>({});
  const { callsign, email, password, confirm } = fields;
  const mismatch = password !== confirm;
  const input = (key: keyof Registration) => (value: string) => {
    setFields(current => ({ ...current, [key]: value }));
    setErrors(current => ({ ...current, [key]: undefined, ...(key === 'password' && { confirm: undefined }) }));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const invalid: Errors = {};
    if (!CALLSIGN_RE.test(callsign.trim())) invalid.callsign = 'Use 3 to 16 letters, numbers, hyphens or underscores.';
    if (!EMAIL_RE.test(email.trim())) invalid.email = 'Enter a valid email address.';
    if (password.length < 6) invalid.password = 'Use at least 6 characters.';
    if (mismatch || !confirm) invalid.confirm = 'The passwords must match.';
    sound.ensure();
    if (!Object.keys(invalid).length) {
      const result = onRegister(callsign, email, password, starter);
      if (result.ok) return;
      invalid[result.field || 'callsign'] = result.error;
    }
    setErrors(invalid);
    sound.denied();
  };

  const strength = [password.length >= 6, password.length >= 10, /[a-z]/.test(password) && /[A-Z]/.test(password), /\d/.test(password), /[^A-Za-z0-9]/.test(password)].filter(Boolean).length;
  const rank = !password ? 0 : password.length < 6 ? 1 : Math.min(4, strength);
  return (
    <>
      <h1 className="register-title">Create <span>Runner ID</span></h1>
      <form className="register-form" onSubmit={submit} noValidate>
        <Field id="reg-call" label="Runner callsign" icon={User} autoComplete="username" value={callsign} onInput={input('callsign')}
          maxLength={16} placeholder="Choose a username" error={errors.callsign} />
        <Field id="reg-email" label="Email" icon={Mail} autoComplete="email" value={email} onInput={input('email')}
          placeholder="runner@neon.net" error={errors.email} />
        <Field id="reg-pass" label="Password" icon={LockKeyhole} autoComplete="new-password" value={password} onInput={input('password')}
          placeholder="At least 6 characters" error={errors.password} />
        {password && <div className="strength" style={{ color: ['#43415e', '#ff546e', '#ff9549', '#fee440', '#00f5d4'][rank] }}>
          {[1,2,3,4].map(n => <span key={n} className={rank >= n ? 'bg-current' : 'bg-slate-800'} />)}
          {['', 'Weak', 'Fair', 'Strong', 'Fortress'][rank]}
        </div>}
        <Field id="reg-confirm" label="Confirm password" icon={ShieldCheck} autoComplete="new-password" value={confirm} onInput={input('confirm')}
          placeholder="Repeat password" error={errors.confirm ?? (confirm && mismatch ? 'The passwords must match.' : '')} />
        <button type="submit" className="access-action">Register runner <ChevronsRight size={19} strokeWidth={3} /></button>
        <p className="signup-reward">Start with {heroById(starter).name} + 200 coins</p>
      </form>
      <div className="access-footer register-footer">
        <span>Already registered?</span>
        <a href="#/login" onClick={() => sound.uiClick()}>Sign in <ArrowRight size={17} /></a>
      </div>
    </>
  );
}