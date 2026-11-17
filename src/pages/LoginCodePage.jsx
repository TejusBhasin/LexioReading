import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { KeyRound, Loader2, CheckCircle2, ArrowRight } from 'lucide-react';

export default function LoginCodePage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const [done, setDone] = useState(false);
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    if (checking) return;
    setError('');
    setChecking(true);
    try {
      const res = await base44.functions.invoke('loginCode', {
        action: 'verify',
        email: email.trim().toLowerCase(),
        code: code.trim(),
      });
      const data = res?.data || {};
      if (data.valid) {
        setDone(true);
        setCode('');
      } else if (data.reason === 'locked') {
        setError('Too many wrong attempts. Try again in a few minutes.');
      } else {
        setError('That email and code do not match.');
      }
    } catch (err) {
      const status = err?.response?.status;
      setError(
        status === 429
          ? 'Too many wrong attempts. Try again in a few minutes.'
          : 'That email and code do not match.'
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center px-4 py-10"
      style={{ background: 'var(--bg-primary)' }}
    >
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-6">
          <img
            src="https://media.base44.com/images/public/user_6a12376d0f4ca5762da03b88/1678f5c8f_Lexio.png"
            alt="Lexio"
            className="h-7 w-auto mb-4"
            style={{ filter: 'brightness(0) invert(1)' }}
          />
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center mb-3"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--lx-border)' }}
          >
            <KeyRound size={18} style={{ color: 'var(--lx-accent)' }} />
          </div>
          <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            Login code
          </h1>
          <p className="text-xs mt-1 text-center" style={{ color: 'var(--text-muted)' }}>
            Enter the code issued for your account.
          </p>
        </div>

        {done ? (
          <div
            className="rounded-xl p-5 text-center space-y-3"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--lx-border)' }}
          >
            <CheckCircle2 size={26} className="mx-auto" style={{ color: '#10b981' }} />
            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Code accepted
            </p>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              That code has been used up and a brand new one was generated for {email.trim().toLowerCase()}.
            </p>
            <button
              onClick={() => navigate('/login')}
              className="lx-btn-primary w-full justify-center text-sm"
            >
              Continue to sign in <ArrowRight size={14} />
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl p-5 space-y-4"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--lx-border)' }}
          >
            <div>
              <label className="text-xs mb-1 block" style={{ color: 'var(--text-muted)' }}>
                Email
              </label>
              <input
                type="email"
                className="lx-input text-sm"
                placeholder="you@example.com"
                autoComplete="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(''); }}
                style={error ? { borderColor: '#f87171' } : {}}
              />
            </div>
            <div>
              <label className="text-xs mb-1 block" style={{ color: 'var(--text-muted)' }}>
                Login code
              </label>
              <textarea
                className="lx-input font-mono text-xs resize-none leading-relaxed"
                rows={4}
                placeholder="Paste your 95-character code"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                value={code}
                onChange={(e) => { setCode(e.target.value); setError(''); }}
                style={error ? { borderColor: '#f87171' } : {}}
              />
            </div>

            {error && <p className="text-xs" style={{ color: '#f87171' }}>{error}</p>}

            <button
              type="submit"
              disabled={checking || !email.trim() || !code.trim()}
              className="lx-btn-primary w-full justify-center text-sm"
            >
              {checking ? <><Loader2 size={14} className="animate-spin" /> Checking...</> : 'Use code'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}