import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Lock,
  Mail,
  Rocket,
  TrendingUp,
  Users,
} from 'lucide-react';
import { api } from '../api';
import BrandMark from '../components/BrandMark';
import { useApp } from '../store';

const FEATURES = [
  { Icon: TrendingUp, label: 'Audience Intelligence', tone: 'rose' },
  { Icon: Heart, label: 'Higher Engagement', tone: 'coral' },
  { Icon: Users, label: 'Genuine Follower Growth', tone: 'violet' },
  { Icon: Rocket, label: 'AI-Powered Strategy', tone: 'magenta' },
];

function InstagramEmblem({ size = 54 }) {
  return (
    <span className="ig-emblem" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}>
      <svg
        viewBox="0 0 24 24"
        width={Math.round(size * 0.56)}
        height={Math.round(size * 0.56)}
        fill="none"
        stroke="#fff"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.3" cy="6.7" r="1.2" fill="#fff" stroke="none" />
      </svg>
    </span>
  );
}

function InstagramOutlineIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="17"
      height="17"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Login() {
  const { login, signup, appName } = useApp();
  const [mode, setMode] = useState('signin');
  const [info, setInfo] = useState({ signup_open: true, invite_required: false });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    api.health().then(setInfo).catch(() => {});
  }, []);

  const create = mode === 'signup';
  const brandTitle = appName || 'Master Growth Engine';

  async function onSubmit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await (create ? signup(email, password, code) : login(email, password));
    } catch (ex) {
      setErr(ex.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <div className="login-grid">
        <section className="login-hero">
          <div className="login-brand">
            <div className="login-brand-mark">
              <BrandMark width={54} height={48} />
            </div>
            <div className="login-brand-sep" />
            <div className="login-brand-text">
              <b>
                MASTER
                <br />
                GROWTH ENGINE
              </b>
              <small>Growth Workspace — Instagram Intelligence</small>
            </div>
          </div>

          <h1 className="login-title">
            Grow Your <span className="login-ig-grad">Instagram</span>
            <br />
            Smarter, Not Harder.
          </h1>
          <p className="login-sub">
            Let our AI Growth Agent analyze, optimize
            <br />
            and grow your Instagram presence — automatically.
          </p>

          <div className="login-showcase">
            <div className="login-left-col">
              <div className="login-features">
                {FEATURES.map(({ Icon, label, tone }) => (
                  <div className="login-feat" key={label}>
                    <span className={`login-feat-ico ${tone}`}>
                      <Icon size={15} />
                    </span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>

              <div className="login-tagline">
                <em>
                  Smarter Growth.
                  <br />
                  Stronger Community.
                </em>
                <svg viewBox="0 0 180 14" width="168" height="12" fill="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="swooshGrad" x1="0" y1="10" x2="176" y2="2" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#e1306c" />
                      <stop offset="65%" stopColor="#fb923c" />
                      <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M3 10 Q 75 2 175 4"
                    stroke="url(#swooshGrad)"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            <div className="login-phone-wrap" aria-hidden="true">
              <img
                src="/art/yge-login-phone.png"
                alt=""
                className="login-phone-art"
              />
            </div>
          </div>
        </section>

        <section className="login-glass" aria-label="Account sign in">
          <div className="login-glass-head">
            <InstagramEmblem size={54} />
            <h2>{create ? 'Create Account' : 'Welcome Back!'}</h2>
            <p>
              {create
                ? `Create your workspace account and connect Instagram with ${brandTitle}`
                : `Sign in to your account and start growing with ${brandTitle}`}
            </p>
          </div>

          <form onSubmit={onSubmit} className="login-form">
            <label className="login-input-wrap">
              <Mail size={16} />
              <input
                type="email"
                required
                placeholder="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
            </label>

            <label className="login-input-wrap">
              <Lock size={16} />
              <input
                type={showPw ? 'text' : 'password'}
                required
                minLength={create ? 8 : undefined}
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={create ? 'new-password' : 'current-password'}
              />
              <button
                type="button"
                className="login-eye"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </label>

            {create && info.invite_required && (
              <label className="login-input-wrap">
                <KeyRound size={16} />
                <input
                  type="text"
                  required
                  placeholder="Invite code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}

            {create && (
              <div className="login-hint">
                Use at least 8 characters. Connect your Instagram right after.
              </div>
            )}

            {err && <div className="note err">{err}</div>}

            <button className="login-submit" type="submit" disabled={busy}>
              <span>{busy ? 'Please wait…' : create ? 'Create Account' : 'Sign In'}</span>
              {!busy && <ArrowRight size={17} />}
            </button>
          </form>

          {(create || info.signup_open) && (
            <>
              <div className="login-or">
                <span>or</span>
              </div>
              <button
                type="button"
                className="login-alt"
                onClick={() => {
                  setMode(create ? 'signin' : 'signup');
                  setErr('');
                }}
              >
                <InstagramOutlineIcon />
                <span>
                  {create
                    ? 'Already have an account? Sign In'
                    : 'Create Account & Connect Instagram'}
                </span>
              </button>
            </>
          )}

          {!create && !info.signup_open && (
            <div className="login-foot">Invite-only workspace. Ask an admin for access.</div>
          )}

          <div className="login-foot">
            By continuing, you use the official Meta Instagram Graph API
            <br />
            with <span>encrypted token storage</span>.
          </div>
        </section>
      </div>
    </div>
  );
}
