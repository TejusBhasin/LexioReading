import React, { useEffect, useState } from 'react';
import { Type } from 'lucide-react';

const MAX_FONT = 48;

// Font size slider + numeric field. Unverified accounts are locked to 12px or
// larger; verified (blue check) accounts can go as small as 0.1px.
export default function FontSizeControl({ value, onChange, isVerified }) {
  const min = isVerified ? 0.1 : 12;
  const [text, setText] = useState(String(value));

  useEffect(() => { setText(String(value)); }, [value]);

  const clamp = (n) => Math.min(MAX_FONT, Math.max(min, n));

  function commit() {
    const n = parseFloat(text);
    const next = Number.isFinite(n) ? clamp(n) : clamp(value);
    setText(String(next));
    onChange(next);
  }

  // Only digits and a single decimal point get through.
  function handleText(raw) {
    setText(raw.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'));
  }

  return (
    <div className="rounded-lg px-3 py-2.5 mb-3 flex flex-wrap items-center gap-3"
      style={{ background: 'var(--bg-card)', border: '1px solid var(--lx-border)' }}>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <Type size={14} style={{ color: 'var(--lx-accent)' }} />
        <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Font size</span>
      </div>

      <input
        type="range"
        min={min}
        max={MAX_FONT}
        step="0.1"
        value={clamp(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 min-w-[120px]"
        style={{ accentColor: 'var(--lx-accent)' }}
        aria-label="Font size slider"
      />

      <input
        type="text"
        inputMode="decimal"
        value={text}
        onChange={(e) => handleText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        className="lx-input text-sm text-center"
        style={{ width: '70px', padding: '0.3rem 0.4rem' }}
        aria-label="Font size in pixels"
      />
      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>px</span>

      <span className="text-[11px] w-full sm:w-auto" style={{ color: 'var(--text-muted)' }}>
        {isVerified ? 'Verified: down to 0.1px' : 'Minimum 12px for unverified accounts'}
      </span>
    </div>
  );
}