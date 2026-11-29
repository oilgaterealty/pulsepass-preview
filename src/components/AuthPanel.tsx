import { useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound, Sparkles, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getPlanDisplayName } from '../lib/plans';
import type { OrderType } from '../types/database';

interface AuthPanelProps {
  pendingPlan: OrderType | null;
  initialReferralCode: string;
  isSupabaseConfigured: boolean;
  onReferralChange: (code: string) => void;
  onAuthenticated: () => void;
  onEnterPreviewMode: () => void;
}

export function AuthPanel({
  pendingPlan,
  initialReferralCode,
  isSupabaseConfigured,
  onReferralChange,
  onAuthenticated,
  onEnterPreviewMode,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [serviceUsername, setServiceUsername] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!supabase) {
      setError(
        'Live Supabase auth is not configured in .env yet. Use Preview Demo below to explore the portal.',
      );
      return;
    }

    if (mode === 'signup') {
      const cleanUser = serviceUsername.trim();
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
        setError('Service username must be 3-32 characters (letters, numbers, ., _, -).');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }

      const normalizedRef = referralCode.trim().toUpperCase();
      onReferralChange(normalizedRef);

      setSubmitting(true);
      try {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              service_username: cleanUser,
              referral_code: normalizedRef || undefined,
            },
          },
        });

        if (signUpErr) throw signUpErr;

        if (data.session) {
          onAuthenticated();
        } else {
          setInfoMessage(
            'Account created! Check your email inbox to confirm your address, then sign in to continue checkout.',
          );
          setMode('signin');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create account');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInErr) throw signInErr;
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrapper">
      {pendingPlan && (
        <div className="banner warning">
          <div className="banner-copy">
            <KeyRound size={18} />
            <span>
              Continue to checkout for <strong>{getPlanDisplayName(pendingPlan)}</strong> after signing in.
            </span>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <UserPlus size={20} color="#f59e0b" />
            <span>{mode === 'signup' ? 'Create Your Access Account' : 'Returning Customer Sign In'}</span>
          </h2>
        </div>

        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`tab-btn ${mode === 'signup' ? 'active' : ''}`}
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
          >
            Create Account
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            className={`tab-btn ${mode === 'signin' ? 'active' : ''}`}
            onClick={() => {
              setMode('signin');
              setError(null);
            }}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="banner error" style={{ marginBottom: '16px' }}>
            <span>{error}</span>
          </div>
        )}
        {infoMessage && (
          <div className="banner success" style={{ marginBottom: '16px' }}>
            <span>{infoMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="auth-email">Email Address</label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="auth-service-username">Desired Service Username</label>
              <input
                id="auth-service-username"
                type="text"
                required
                placeholder="alex_access"
                value={serviceUsername}
                onChange={(e) => setServiceUsername(e.target.value)}
              />
              <span className="field-hint">
                Reused for automated service provisioning alongside your chosen password.
              </span>
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              placeholder="Minimum 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="auth-referral">Referral Code (Optional)</label>
              <input
                id="auth-referral"
                type="text"
                className="mono"
                placeholder="PPXXXXXX"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              />
              <span className="field-hint">
                Locks to your account on signup (even on a 1-day trial). No discount on your checkout; credits your friend once you pay.
              </span>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
            <span>
              {submitting
                ? 'Please wait...'
                : mode === 'signup'
                  ? 'Create Account & Continue'
                  : 'Sign In to Portal'}
            </span>
            <ArrowRight size={16} />
          </button>
        </form>

        {!isSupabaseConfigured && (
          <div style={{ marginTop: '18px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
            <button type="button" className="btn btn-full" onClick={onEnterPreviewMode}>
              <Sparkles size={16} color="#f59e0b" />
              <span>Launch Portal Demo Preview (No Backend Required)</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
