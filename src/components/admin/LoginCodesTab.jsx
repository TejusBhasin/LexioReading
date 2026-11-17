import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { KeyRound, Plus, RotateCw, Copy, Eye, EyeOff, Check, ShieldOff, ShieldCheck, Search } from 'lucide-react';

export default function LoginCodesTab() {
  const [codes, setCodes] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [revealed, setRevealed] = useState({});
  const [copied, setCopied] = useState(null);
  const [busy, setBusy] = useState(null);
  const [newEmail, setNewEmail] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { load(); }, []);

  async function call(payload) {
    const res = await base44.functions.invoke('loginCode', payload);
    return res?.data || {};
  }

  async function load() {
    setLoading(true);
    const data = await call({ action: 'list' });
    setCodes(data.codes || []);
    setUsers(data.users || []);
    setLoading(false);
  }

  async function rotate(email) {
    setBusy(email);
    await call({ action: 'rotate', email });
    await load();
    setBusy(null);
  }

  async function toggleStatus(record) {
    setBusy(record.user_email);
    await call({
      action: 'setStatus',
      email: record.user_email,
      status: record.status === 'active' ? 'revoked' : 'active',
    });
    await load();
    setBusy(null);
  }

  async function ensureAll() {
    setBusy('__all__');
    const data = await call({ action: 'ensureAll' });
    setNotice(`${data.created || 0} new code(s) generated.`);
    setTimeout(() => setNotice(''), 4000);
    await load();
    setBusy(null);
  }

  async function copy(email, code) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(email);
      setTimeout(() => setCopied(null), 1800);
    } catch (e) {
      setCopied(null);
    }
  }

  const byEmail = {};
  codes.forEach(c => { byEmail[String(c.user_email || '').toLowerCase()] = c; });

  const rows = users
    .map(u => ({ email: String(u.email || '').toLowerCase(), record: byEmail[String(u.email || '').toLowerCase()] || null }))
    .concat(
      codes
        .filter(c => !users.some(u => String(u.email || '').toLowerCase() === String(c.user_email || '').toLowerCase()))
        .map(c => ({ email: String(c.user_email || '').toLowerCase(), record: c }))
    )
    .filter(r => !search.trim() || r.email.includes(search.trim().toLowerCase()));

  const missingCount = users.filter(
    u => !byEmail[String(u.email || '').toLowerCase()]
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Login codes</p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            One 95-character code per account at /logincode. Using a code replaces it with a fresh one.
          </p>
        </div>
        <button onClick={ensureAll} disabled={busy === '__all__'} className="lx-btn-primary text-sm">
          <Plus size={13} />
          {busy === '__all__' ? 'Generating...' : `Generate missing (${missingCount})`}
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded text-xs flex items-center gap-2"
          style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981', border: '1px solid rgba(16,185,129,0.3)' }}>
          <Check size={13} /> {notice}
        </div>
      )}

      <div className="flex gap-2">
        <input className="lx-input text-sm flex-1" placeholder="Filter by email..."
          value={search} onChange={e => setSearch(e.target.value)} />
        <button className="lx-btn-ghost text-sm px-3"><Search size={14} /></button>
      </div>

      <div className="flex gap-2">
        <input className="lx-input text-sm flex-1" placeholder="New account email..."
          value={newEmail} onChange={e => setNewEmail(e.target.value)} />
        <button
          onClick={async () => {
            const mail = newEmail.trim().toLowerCase();
            if (!mail) return;
            setBusy('__new__');
            await call({ action: 'create', email: mail });
            setNewEmail('');
            await load();
            setBusy(null);
          }}
          disabled={busy === '__new__' || !newEmail.trim()}
          className="lx-btn-primary text-sm"
        >
          <KeyRound size={13} /> Add code
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>Loading codes...</p>
      ) : (
        <div className="space-y-2">
          {rows.length === 0 && (
            <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>No accounts found.</p>
          )}
          {rows.map(({ email, record }) => {
            const isShown = !!revealed[email];
            return (
              <div key={email} className="rounded-lg p-3 space-y-2"
                style={{
                  background: 'var(--bg-card)',
                  border: `1px solid ${record?.status === 'active' ? 'var(--lx-border)' : 'rgba(248,113,113,0.3)'}`,
                  opacity: record ? 1 : 0.75,
                }}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>{email}</p>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {record
                        ? `${record.status === 'active' ? 'Active' : 'Revoked'} · used ${record.used_count || 0}×${record.used_at ? ` · last ${new Date(record.used_at).toLocaleDateString()}` : ''}`
                        : 'No code yet'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {record && (
                      <button onClick={() => setRevealed(r => ({ ...r, [email]: !r[email] }))}
                        className="text-xs px-2 py-1 rounded flex items-center gap-1"
                        style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                        {isShown ? <EyeOff size={12} /> : <Eye size={12} />}
                        {isShown ? 'Hide' : 'Show'}
                      </button>
                    )}
                    {record && (
                      <button onClick={() => copy(email, record.code)}
                        className="text-xs px-2 py-1 rounded flex items-center gap-1"
                        style={{ background: 'var(--bg-elevated)', color: copied === email ? '#10b981' : 'var(--text-secondary)' }}>
                        {copied === email ? <Check size={12} /> : <Copy size={12} />}
                        {copied === email ? 'Copied' : 'Copy'}
                      </button>
                    )}
                    <button onClick={() => rotate(email)} disabled={busy === email}
                      className="text-xs px-2 py-1 rounded flex items-center gap-1"
                      style={{ background: 'rgba(245,214,35,0.12)', color: 'var(--lx-accent)' }}>
                      <RotateCw size={12} className={busy === email ? 'animate-spin' : ''} />
                      {record ? 'New code' : 'Generate'}
                    </button>
                    {record && (
                      <button onClick={() => toggleStatus(record)} disabled={busy === email}
                        className="text-xs px-2 py-1 rounded flex items-center gap-1"
                        style={{
                          background: record.status === 'active' ? 'rgba(248,113,113,0.1)' : 'rgba(16,185,129,0.1)',
                          color: record.status === 'active' ? '#f87171' : '#10b981',
                        }}>
                        {record.status === 'active' ? <ShieldOff size={12} /> : <ShieldCheck size={12} />}
                        {record.status === 'active' ? 'Revoke' : 'Enable'}
                      </button>
                    )}
                  </div>
                </div>
                {record && isShown && (
                  <p className="text-xs font-mono break-all leading-relaxed px-2 py-2 rounded"
                    style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                    {record.code}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}