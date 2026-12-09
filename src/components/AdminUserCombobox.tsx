import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, X } from 'lucide-react';

export interface AdminUserComboboxOption {
  id: string;
  label: string;
  username?: string | null;
  email?: string | null;
  meta?: string | null;
}

interface AdminUserComboboxProps {
  options: AdminUserComboboxOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  emptyValue?: string;
  emptyLabel?: string;
  disabled?: boolean;
  required?: boolean;
  style?: React.CSSProperties;
}

function norm(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const AdminUserCombobox: React.FC<AdminUserComboboxProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Digite o nome, @arroba ou e-mail...',
  emptyValue = '',
  emptyLabel,
  disabled = false,
  required = false,
  style,
}) => {
  const selected = useMemo(
    () => (value && value !== emptyValue ? options.find((o) => o.id === value) || null : null),
    [options, value, emptyValue]
  );

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  // Sync displayed text whenever external value changes
  useEffect(() => {
    if (selected) {
      setQuery(selected.username ? `${selected.label} (@${selected.username})` : selected.label);
    } else if (!open) {
      setQuery('');
    }
  }, [selected, open]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        if (selected) {
          setQuery(selected.username ? `${selected.label} (@${selected.username})` : selected.label);
        } else {
          setQuery('');
        }
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open, selected]);

  const filtered = useMemo(() => {
    const raw = norm(query);
    const q = raw.replace(/^@+/, '');
    if (!q) {
      return { items: options.slice(0, 8), total: options.length };
    }
    const scored: { opt: AdminUserComboboxOption; score: number }[] = [];
    for (const opt of options) {
      const nLabel = norm(opt.label);
      const nUser = norm(opt.username || '').replace(/^@+/, '');
      const nEmail = norm(opt.email || '');
      const nId = norm(opt.id);

      let score = 0;
      if (nUser && nUser === q) score = 100;
      else if (nLabel === q || nEmail === q) score = 95;
      else if (nUser && nUser.startsWith(q)) score = 85;
      else if (nLabel.startsWith(q)) score = 80;
      else if (nEmail.startsWith(q)) score = 70;
      else if (nUser && nUser.includes(q)) score = 60;
      else if (nLabel.includes(q)) score = 50;
      else if (nEmail.includes(q)) score = 40;
      else if (nId.includes(q)) score = 20;

      if (score > 0) scored.push({ opt, score });
    }
    scored.sort((a, b) => b.score - a.score || a.opt.label.localeCompare(b.opt.label));
    return {
      items: scored.slice(0, 8).map((s) => s.opt),
      total: scored.length,
    };
  }, [options, query]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, open]);

  const selectOption = (opt: AdminUserComboboxOption) => {
    onChange(opt.id);
    setQuery(opt.username ? `${opt.label} (@${opt.username})` : opt.label);
    setOpen(false);
  };

  const clearSelection = () => {
    onChange(emptyValue);
    setQuery('');
    setOpen(false);
  };

  const handleInputChange = (val: string) => {
    setQuery(val);
    setOpen(true);
    // If user clears input completely, reset value to emptyValue
    if (!val.trim()) {
      if (value !== emptyValue) onChange(emptyValue);
      return;
    }
    // Real-time auto-recognition on exact @username or exact email match
    const q = norm(val).replace(/^@+/, '');
    if (q.length >= 3) {
      const exact = options.find((o) => {
        const u = norm(o.username || '').replace(/^@+/, '');
        const e = norm(o.email || '');
        return (u && u === q) || (e && e === q);
      });
      if (exact && exact.id !== value) {
        onChange(exact.id);
      } else if (!exact && value !== emptyValue) {
        // User edited text away from previously selected item
        onChange(emptyValue);
      }
    } else if (value !== emptyValue) {
      onChange(emptyValue);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((i) => Math.min(i + 1, Math.max(0, filtered.items.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && filtered.items[highlightIdx]) {
        e.preventDefault();
        selectOption(filtered.items[highlightIdx]);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', ...style }}>
      {/* Hidden input for native HTML5 form required validation when needed */}
      {required && (
        <input
          type="text"
          tabIndex={-1}
          required
          value={selected ? selected.id : ''}
          onChange={() => {}}
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0,
            pointerEvents: 'none',
            width: '100%',
            height: '100%',
          }}
        />
      )}

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 11,
            color: selected ? '#22c55e' : 'var(--adm-text-3, #71717a)',
            pointerEvents: 'none',
          }}
        />
        <input
          type="text"
          className="adm-input"
          disabled={disabled}
          value={query}
          placeholder={emptyLabel && !selected ? `${placeholder} (${emptyLabel})` : placeholder}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              if (selected) setQuery('');
            }
          }}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          autoComplete="off"
          style={{
            width: '100%',
            paddingLeft: 32,
            paddingRight: selected && !disabled ? 52 : 28,
            borderColor: selected ? 'rgba(34, 197, 94, 0.45)' : undefined,
          }}
        />
        {selected && !disabled && (
          <div style={{ position: 'absolute', right: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
            <Check size={13} style={{ color: '#22c55e' }} />
            <button
              type="button"
              onClick={clearSelection}
              title="Limpar seleção"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: 'none',
                borderRadius: 6,
                color: '#a1a1aa',
                cursor: 'pointer',
                width: 20,
                height: 20,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
              }}
            >
              <X size={12} />
            </button>
          </div>
        )}
      </div>

      {open && !disabled && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 80,
            background: '#121216',
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 10,
            boxShadow: '0 14px 36px rgba(0,0,0,0.65)',
            overflow: 'hidden',
            maxHeight: 280,
            overflowY: 'auto',
          }}
        >
          {emptyLabel && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                clearSelection();
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                background: !selected ? 'rgba(249,115,22,0.12)' : 'transparent',
                border: 'none',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                color: !selected ? '#fb923c' : '#a1a1aa',
                fontSize: 12.5,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>{emptyLabel}</span>
              {!selected && <Check size={13} />}
            </button>
          )}

          {filtered.items.length === 0 ? (
            <div style={{ padding: '12px 14px', fontSize: 12.5, color: '#71717a', textAlign: 'center' }}>
              Nenhum usuário encontrado para "{query}".
            </div>
          ) : (
            <>
              {filtered.items.map((opt, idx) => {
                const isSelected = opt.id === value;
                const isHighlighted = idx === highlightIdx;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onMouseEnter={() => setHighlightIdx(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOption(opt);
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '9px 12px',
                      background: isHighlighted
                        ? 'rgba(249,115,22,0.14)'
                        : isSelected
                          ? 'rgba(34,197,94,0.08)'
                          : 'transparent',
                      border: 'none',
                      borderBottom: '1px solid rgba(255,255,255,0.04)',
                      color: '#f4f4f5',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 500 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {opt.label}
                        </span>
                        {opt.username && (
                          <span style={{ color: '#fb923c', fontSize: 11.5, fontFamily: 'monospace', flexShrink: 0 }}>
                            @{opt.username}
                          </span>
                        )}
                      </div>
                      {opt.email && (
                        <div style={{ fontSize: 11, color: '#71717a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {opt.email}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                      {opt.meta && (
                        <span style={{ fontSize: 11, color: '#a1a1aa', fontFamily: 'monospace' }}>
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && <Check size={13} style={{ color: '#22c55e' }} />}
                    </div>
                  </button>
                );
              })}
              {filtered.total > filtered.items.length && (
                <div style={{ padding: '6px 12px', fontSize: 11, color: '#71717a', textAlign: 'center', background: 'rgba(255,255,255,0.02)' }}>
                  Mostrando {filtered.items.length} de {filtered.total} usuários — continue digitando para filtrar
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
