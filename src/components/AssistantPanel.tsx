/* Hallmark · pre-emit critique: P5 H5 E5 S5 R5 V5 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  ShieldCheck,
  CreditCard,
  MapPin,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  Navigation,
  Phone,
  Clock,
} from 'lucide-react';
import { MerchantAvatar } from './MerchantAvatar';
import { MarkdownContent } from '../utils/renderMarkdown';

export type AssistantTabTarget = 'home' | 'insights' | 'card' | 'account' | 'deposit' | 'withdraw';

export interface CommerceProductItem {
  name: string;
  price?: string;
  store: string;
  storeDescriptor: string;
  highlight?: string;
  imageUrl?: string | null;
  fallbackImageUrl?: string | null;
  productUrl?: string | null;
}

export interface LocationMapItem {
  name: string;
  storeDescriptor: string;
  address: string;
  tag?: string;
  phone?: string;
  hours?: string;
  note?: string;
  lat: number | null;
  lon: number | null;
  embedUrl: string;
  googleMapsUrl: string;
  appleMapsUrl: string;
}

export interface WebSourceItem {
  title: string;
  url: string;
  domain: string;
}

export type AssistantWidget =
  | {
      type: 'account_summary';
      title: string;
      availableUsdt: number;
      pendingHoldUsdt: number;
      totalCardSpentUsdt: number;
      totalDepositedUsdt: number;
      kycStatus: string;
      cardLast4?: string | null;
      inviteCode?: string | null;
      referralsCount?: number;
      referralsGoal?: number;
    }
  | {
      type: 'spending_breakdown';
      title: string;
      days: number;
      totalSpentUsd: number;
      totalInUsd: number;
      dailyAvgUsd: number;
      txCount: number;
      categories: Array<{ name: string; amountUsd: number; pct: number }>;
    }
  | {
      type: 'merchant_ranking';
      title: string;
      items: Array<{
        name: string;
        descriptor: string;
        category: string;
        count: number;
        totalUsd: number;
        pct: number;
      }>;
    }
  | {
      type: 'transaction_list';
      title: string;
      items: Array<{
        id: string;
        description: string;
        timestamp: string;
        amountUsd: number;
        isInflow: boolean;
        cardLast4?: string | null;
        status?: string | null;
      }>;
    }
  | {
      type: 'brand_showcase';
      title: string;
      subtitle?: string;
      brands: Array<{
        name: string;
        descriptor: string;
        tag?: string;
        note?: string;
        amountUsd?: number;
      }>;
    }
  | {
      type: 'product_cards';
      title: string;
      products: Array<{
        name: string;
        tag: string;
        description: string;
        fee?: string;
        actionTab?: AssistantTabTarget;
        actionLabel?: string;
      }>;
    }
  | {
      type: 'commerce_products';
      title: string;
      subtitle?: string;
      items: CommerceProductItem[];
    }
  | {
      type: 'location_map';
      title: string;
      subtitle?: string;
      locations: LocationMapItem[];
    };

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  widgets?: AssistantWidget[];
  error?: boolean;
}

interface AssistantPanelProps {
  username: string;
  fullName?: string;
  avatarUrl?: string | null;
  displayCurrency: 'USD' | 'BRL';
  usdBrlRate: number;
  resetSignal?: number;
  onHasMessagesChange?: (hasMessages: boolean) => void;
  onLoadingChange?: (loading: boolean) => void;
  onNavigateTab: (tab: AssistantTabTarget) => void;
}

const STARTER_PROMPTS = [
  { label: 'Resumo da minha conta e saldo', prompt: 'Faça um resumo executivo da minha conta KorePay.' },
  { label: 'Onde mais gastei nos últimos 30 dias', prompt: 'Onde mais gastei nos últimos 30 dias e qual minha média diária?' },
  { label: 'Endereço da Best Buy em Orlando no mapa', prompt: 'Qual o endereço da Best Buy em Orlando? Mostre no mapa.' },
];

function fmtMoney(amountUsd: number, currency: 'USD' | 'BRL', rate: number, signedPlus = false): string {
  const val = currency === 'BRL' ? amountUsd * rate : amountUsd;
  const formatted = Math.abs(val).toLocaleString(currency === 'BRL' ? 'pt-BR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = signedPlus && val > 0 ? '+' : val < 0 ? '-' : '';
  return currency === 'BRL' ? `${prefix}R$ ${formatted}` : `${prefix}$${formatted}`;
}

function fmtShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d
    .toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    .replace(/\./g, '')
    .replace(/\s+de\s+/i, ' ');
}

function getUserInitials(fullName?: string, username?: string): string {
  const src = (fullName || username || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return src.replace(/^@/, '').slice(0, 2).toUpperCase() || 'KP';
}

const UserAvatarBadge: React.FC<{
  avatarUrl?: string | null;
  fullName?: string;
  username?: string;
  size?: number;
}> = ({ avatarUrl, fullName, username, size = 26 }) => {
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    setImgErr(false);
  }, [avatarUrl]);

  const initials = getUserInitials(fullName, username);

  return (
    <div
      className="kp-avatar-badge"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9.5, Math.round(size * 0.38)),
      }}
    >
      {avatarUrl && !imgErr ? (
        <img
          src={avatarUrl}
          alt={username || 'Usuário'}
          onError={() => setImgErr(true)}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
};

const CommerceProductTile: React.FC<{ item: CommerceProductItem; single?: boolean }> = ({ item, single }) => {
  const initialSrc = item.imageUrl || item.fallbackImageUrl || null;
  const [src, setSrc] = useState<string | null>(initialSrc);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setSrc(item.imageUrl || item.fallbackImageUrl || null);
    setLoaded(false);
  }, [item.imageUrl, item.fallbackImageUrl]);

  const handleImgError = () => {
    if (src && item.fallbackImageUrl && src !== item.fallbackImageUrl) {
      setSrc(item.fallbackImageUrl);
      setLoaded(false);
    } else {
      setSrc(null);
    }
  };

  const inner = (
    <>
      <div className={`kp-prod-media ${single ? 'is-single' : ''} ${src ? 'has-img' : ''}`}>
        {src && !loaded && <div className="kp-img-shimmer" />}
        {src ? (
          <img
            src={src}
            alt={item.name}
            loading="lazy"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={handleImgError}
            className="kp-prod-img"
            style={{ opacity: loaded ? 1 : 0 }}
          />
        ) : (
          <MerchantAvatar description={item.storeDescriptor || item.store} size={38} />
        )}

        <div className="kp-prod-store-pill">
          <MerchantAvatar description={item.storeDescriptor || item.store} size={15} />
          <span className="kp-prod-store-name">{item.store}</span>
        </div>
      </div>

      <div className={`kp-prod-body ${single ? 'is-single' : ''}`}>
        <div>
          <div className="kp-prod-title">{item.name}</div>
          {item.highlight && <div className="kp-prod-sub">{item.highlight}</div>}
        </div>
        <div className="kp-prod-foot">
          <span className={`kp-prod-price ${item.price ? '' : 'is-muted'}`}>{item.price || 'Ver oferta'}</span>
          <span className="kp-prod-arrow">
            <ArrowUpRight size={12} />
          </span>
        </div>
      </div>
    </>
  );

  if (item.productUrl) {
    return (
      <a
        href={item.productUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={`kp-prod-card ${single ? 'is-single' : ''}`}
      >
        {inner}
      </a>
    );
  }

  return <div className={`kp-prod-card ${single ? 'is-single' : ''}`}>{inner}</div>;
};

const LocationMapWidget: React.FC<{
  title: string;
  subtitle?: string;
  locations: LocationMapItem[];
}> = ({ title, subtitle, locations }) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [copied, setCopied] = useState(false);

  const active = locations[selectedIdx] || locations[0];
  if (!active) return null;

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(active.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  return (
    <div className="kp-card">
      <div className="kp-card-head">
        <div style={{ minWidth: 0 }}>
          <div className="kp-card-title">{title}</div>
          {subtitle && <div className="kp-card-sub">{subtitle}</div>}
        </div>
        <button type="button" onClick={() => setShowMap((v) => !v)} className="kp-pill-btn">
          <MapPin size={11} />
          <span>{showMap ? 'Ocultar mapa' : 'Ver mapa'}</span>
        </button>
      </div>

      {locations.length > 1 && (
        <div className="kp-loc-tabs hide-scrollbar">
          {locations.map((loc, idx) => {
            const isSel = idx === selectedIdx;
            const shortLabel = loc.tag || loc.name.split('·')[1]?.trim() || `Unidade ${idx + 1}`;
            return (
              <button
                key={`${loc.name}-${idx}`}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`kp-loc-tab ${isSel ? 'is-active' : ''}`}
              >
                {idx + 1}. {shortLabel}
              </button>
            );
          })}
        </div>
      )}

      <div className="kp-loc-box">
        <MerchantAvatar description={active.storeDescriptor || active.name} size={36} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="kp-loc-name-row">
            <span className="kp-loc-name">{active.name}</span>
            {active.tag && <span className="kp-tag">{active.tag}</span>}
          </div>
          <div className="kp-loc-addr">{active.address}</div>
          {(active.phone || active.hours) && (
            <div className="kp-loc-meta">
              {active.phone && (
                <span className="kp-loc-meta-item">
                  <Phone size={10.5} /> {active.phone}
                </span>
              )}
              {active.hours && (
                <span className="kp-loc-meta-item">
                  <Clock size={10.5} /> {active.hours}
                </span>
              )}
            </div>
          )}
          {active.note && <div className="kp-loc-note">{active.note}</div>}
        </div>
      </div>

      {showMap && (
        <div className={`kp-map-frame ${mapExpanded ? 'is-expanded' : ''}`}>
          <iframe
            key={active.embedUrl}
            src={active.embedUrl}
            title={`Mapa ${active.name}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            style={{ width: '100%', height: '100%', border: 0, display: 'block' }}
          />
          <button
            type="button"
            onClick={() => setMapExpanded((v) => !v)}
            title={mapExpanded ? 'Reduzir mapa' : 'Expandir mapa'}
            className="kp-map-expand"
          >
            {mapExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
        </div>
      )}

      <div className="kp-map-actions">
        <a href={active.googleMapsUrl} target="_blank" rel="noopener noreferrer" className="kp-map-btn">
          <Navigation size={11.5} />
          <span>Google Maps</span>
          <ArrowUpRight size={11} />
        </a>
        <a href={active.appleMapsUrl} target="_blank" rel="noopener noreferrer" className="kp-map-btn">
          <MapPin size={11.5} />
          <span>Apple Maps</span>
          <ArrowUpRight size={11} />
        </a>
        <button type="button" onClick={copyAddress} className={`kp-map-btn is-copy ${copied ? 'is-copied' : ''}`}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? 'Copiado' : 'Copiar'}</span>
        </button>
      </div>
    </div>
  );
};

export const AssistantPanel: React.FC<AssistantPanelProps> = ({
  username,
  fullName,
  avatarUrl,
  displayCurrency,
  usdBrlRate,
  resetSignal = 0,
  onHasMessagesChange,
  onLoadingChange,
  onNavigateTab,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const msgNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const lastScrolledMsgIdRef = useRef<string | null>(null);

  const firstName = (fullName || username || 'Lucas').trim().split(/\s+/)[0] || 'Lucas';

  useEffect(() => {
    if (resetSignal > 0) {
      setMessages([]);
      setInput('');
      lastScrolledMsgIdRef.current = null;
    }
  }, [resetSignal]);

  useEffect(() => {
    onHasMessagesChange?.(messages.length > 0);
  }, [messages.length, onHasMessagesChange]);

  useEffect(() => {
    onLoadingChange?.(loading);
  }, [loading, onLoadingChange]);

  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    if (messages.length === 0) {
      lastScrolledMsgIdRef.current = null;
      setShowScrollDown(false);
      return;
    }
    const lastMsg = messages[messages.length - 1];
    if (lastMsg.role === 'user' || loading) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      lastScrolledMsgIdRef.current = lastMsg.id;
      return;
    }
    if (lastMsg.role === 'assistant' && lastScrolledMsgIdRef.current !== lastMsg.id) {
      lastScrolledMsgIdRef.current = lastMsg.id;
      requestAnimationFrame(() => {
        const node = msgNodesRef.current.get(lastMsg.id);
        if (!node || !scrollAreaRef.current) return;
        const container = scrollAreaRef.current;
        const deltaTop = node.getBoundingClientRect().top - container.getBoundingClientRect().top;
        container.scrollTo({
          top: Math.max(0, container.scrollTop + deltaTop - 6),
          behavior: 'smooth',
        });
      });
    }
  }, [messages, loading]);

  const handleScroll = () => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(messages.length > 0 && distFromBottom > 110);
  };

  const scrollToBottom = () => {
    scrollAreaRef.current?.scrollTo({
      top: scrollAreaRef.current.scrollHeight,
      behavior: 'smooth',
    });
  };

  const sendMessage = async (textRaw?: string) => {
    const visibleText = String(textRaw ?? input).trim();
    if (!visibleText || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: visibleText,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/rain-gateway?action=ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayCurrency,
          usdBrlRate,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Erro HTTP ${res.status}`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: String(data.reply || ''),
          widgets: Array.isArray(data.widgets) ? data.widgets : [],
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Não foi possível concluir sua solicitação agora.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const renderWidget = (w: AssistantWidget, idx: number) => {
    if (w.type === 'location_map') {
      return <LocationMapWidget key={idx} title={w.title} subtitle={w.subtitle} locations={w.locations} />;
    }

    if (w.type === 'commerce_products') {
      const isSingle = w.items.length === 1;
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-head">
            <div style={{ minWidth: 0 }}>
              <div className="kp-card-title">{w.title}</div>
              {w.subtitle && <div className="kp-card-sub">{w.subtitle}</div>}
            </div>
            <span className="kp-count-badge">
              {w.items.length} {w.items.length === 1 ? 'item' : 'itens'}
            </span>
          </div>
          <div className={`kp-prod-grid ${isSingle ? 'is-single' : ''}`}>
            {w.items.map((item, i) => (
              <CommerceProductTile key={`${item.name}-${i}`} item={item} single={isSingle} />
            ))}
          </div>
        </div>
      );
    }

    if (w.type === 'account_summary') {
      const kycOk = w.kycStatus === 'APPROVED';
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-head">
            <span className="kp-card-title">Posição da conta</span>
            <span className={`kp-kyc-badge ${kycOk ? 'is-ok' : ''}`}>
              <ShieldCheck size={11} /> {kycOk ? 'Verificada' : w.kycStatus}
            </span>
          </div>

          <div>
            <div className="kp-card-sub">Saldo disponível</div>
            <div className="kp-big-num">{fmtMoney(w.availableUsdt, displayCurrency, usdBrlRate)}</div>
          </div>

          <div className="kp-stat-grid">
            <button type="button" className="kp-stat-tile" onClick={() => onNavigateTab('deposit')}>
              <span className="kp-stat-label">Depositado</span>
              <span className="kp-stat-val is-green">{fmtMoney(w.totalDepositedUsdt, displayCurrency, usdBrlRate, true)}</span>
            </button>
            <button type="button" className="kp-stat-tile" onClick={() => onNavigateTab('insights')}>
              <span className="kp-stat-label">Cartão</span>
              <span className="kp-stat-val">{fmtMoney(w.totalCardSpentUsdt, displayCurrency, usdBrlRate)}</span>
            </button>
            <button type="button" className="kp-stat-tile" onClick={() => onNavigateTab('card')}>
              <span className="kp-stat-label">Visa USDT</span>
              <span className="kp-stat-val is-card">
                <CreditCard size={12} />
                <span>{w.cardLast4 ? `••${w.cardLast4}` : 'Ativo'}</span>
              </span>
            </button>
          </div>
        </div>
      );
    }

    if (w.type === 'spending_breakdown') {
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-head">
            <span className="kp-card-title">{w.title}</span>
            <span className="kp-card-sub">{w.txCount} transações</span>
          </div>
          <div className="kp-spend-head">
            <span className="kp-big-num">{fmtMoney(w.totalSpentUsd, displayCurrency, usdBrlRate)}</span>
            <span className="kp-card-sub">{fmtMoney(w.dailyAvgUsd, displayCurrency, usdBrlRate)}/dia</span>
          </div>
          {w.categories.length > 0 && (
            <div className="kp-cat-list">
              {w.categories.map((c, i) => (
                <div key={c.name} className="kp-cat-item">
                  <div className="kp-cat-row">
                    <span className="kp-cat-name">{c.name}</span>
                    <span className="kp-cat-val">
                      {fmtMoney(c.amountUsd, displayCurrency, usdBrlRate)} · {c.pct}%
                    </span>
                  </div>
                  <div className="kp-bar-track">
                    <div
                      className={`kp-bar-fill ${i === 0 ? 'is-primary' : ''}`}
                      style={{ width: `${Math.max(4, c.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (w.type === 'merchant_ranking') {
      const topUsd = Math.max(w.items[0]?.totalUsd || 1, 1);
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-title">{w.title}</div>
          <div className="kp-rank-list">
            {w.items.map((m, i) => (
              <button
                key={`${m.name}-${i}`}
                type="button"
                className="kp-rank-row"
                onClick={() => sendMessage(`Mostre minhas compras na ${m.name}.`)}
              >
                <div className="kp-rank-top">
                  <div className="kp-rank-left">
                    <MerchantAvatar description={m.descriptor} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <div className="kp-rank-name">{m.name}</div>
                      <div className="kp-card-sub">
                        {m.category} · {m.count} {m.count === 1 ? 'compra' : 'compras'}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="kp-rank-amt">{fmtMoney(m.totalUsd, displayCurrency, usdBrlRate)}</div>
                    <div className="kp-card-sub">{m.pct}%</div>
                  </div>
                </div>
                <div className="kp-bar-track is-thin">
                  <div
                    className={`kp-bar-fill ${i === 0 ? 'is-primary' : ''}`}
                    style={{ width: `${Math.max(6, Math.round((m.totalUsd / topUsd) * 100))}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (w.type === 'transaction_list') {
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-title">{w.title}</div>
          <div className="kp-tx-list">
            {w.items.map((tx) => (
              <div key={tx.id} className="kp-tx-row">
                <div className="kp-tx-left">
                  <MerchantAvatar description={tx.description} size={32} />
                  <div style={{ minWidth: 0 }}>
                    <div className="kp-tx-name">{tx.description}</div>
                    <div className="kp-card-sub">
                      {fmtShortDate(tx.timestamp)}
                      {tx.cardLast4 ? ` · Visa •••• ${tx.cardLast4}` : ''}
                    </div>
                  </div>
                </div>
                <span className={`kp-tx-amt ${tx.isInflow ? 'is-in' : ''}`}>
                  {tx.isInflow
                    ? fmtMoney(tx.amountUsd, displayCurrency, usdBrlRate, true)
                    : `-${fmtMoney(tx.amountUsd, displayCurrency, usdBrlRate)}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (w.type === 'brand_showcase') {
      return (
        <div key={idx} className="kp-card">
          <div>
            <div className="kp-card-title">{w.title}</div>
            {w.subtitle && <div className="kp-card-sub">{w.subtitle}</div>}
          </div>
          <div className="kp-brand-list">
            {w.brands.map((b, i) => (
              <button
                key={`${b.name}-${i}`}
                type="button"
                className="kp-brand-row"
                onClick={() => sendMessage(`Pesquise produtos populares e preços na ${b.name}.`)}
              >
                <div className="kp-brand-left">
                  <MerchantAvatar description={b.descriptor} size={34} />
                  <div style={{ minWidth: 0 }}>
                    <div className="kp-brand-name-row">
                      <span className="kp-brand-name">{b.name}</span>
                      {b.tag && <span className="kp-tag">{b.tag}</span>}
                    </div>
                    {b.note && <div className="kp-brand-note">{b.note}</div>}
                  </div>
                </div>
                {typeof b.amountUsd === 'number' ? (
                  <span className="kp-brand-amt">{fmtMoney(b.amountUsd, displayCurrency, usdBrlRate)}</span>
                ) : (
                  <ArrowUpRight size={14} className="kp-brand-chevron" />
                )}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (w.type === 'product_cards') {
      return (
        <div key={idx} className="kp-card">
          <div className="kp-card-title">{w.title}</div>
          <div className="kp-feature-list">
            {w.products.map((p, i) => (
              <div key={`${p.name}-${i}`} className="kp-feature-card">
                <div className="kp-feature-head">
                  <span className="kp-feature-name">{p.name}</span>
                  <span className="kp-tag">{p.tag}</span>
                </div>
                <div className="kp-feature-desc">{p.description}</div>
                {p.fee && <div className="kp-feature-fee">{p.fee}</div>}
                {p.actionTab && (
                  <button type="button" className="kp-pill-btn" onClick={() => onNavigateTab(p.actionTab!)}>
                    <span>{p.actionLabel || 'Abrir'}</span>
                    <ArrowUpRight size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  const canSend = !loading && input.trim().length > 0;

  return (
    <div className="kp-ai-root">
      <style>{`
        .kp-ai-root {
          --kp-bg: #09090b;
          --kp-surface: #131418;
          --kp-surface-2: #191b20;
          --kp-surface-3: #22242c;
          --kp-border: rgba(255, 255, 255, 0.08);
          --kp-border-strong: rgba(255, 255, 255, 0.16);
          --kp-text: #fafafa;
          --kp-text-soft: #d4d4d8;
          --kp-muted: #8c929c;
          --kp-accent: #ff6b2b;
          --kp-accent-soft: rgba(255, 107, 43, 0.14);
          --kp-green: #34d399;
          --kp-green-soft: rgba(52, 211, 153, 0.12);
          --kp-danger: #fca5a5;
          --kp-danger-bg: rgba(239, 68, 68, 0.1);
          --kp-danger-border: rgba(239, 68, 68, 0.25);
          --kp-media-bg: #f6f6f8;
          --kp-font: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);

          position: relative;
          display: flex;
          flex-direction: column;
          flex: 1;
          min-height: 0;
          height: 100%;
          font-family: var(--kp-font);
          overflow-x: clip;
        }
        @keyframes kpSpin { to { transform: rotate(360deg); } }
        @keyframes kpFadeUp {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes kpShimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        .kp-scroll {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          overflow-x: clip;
          display: flex;
          flex-direction: column;
          padding-bottom: 14px;
        }
        .kp-welcome {
          flex: 1;
          display: flex;
          flex-direction: column;
          justify-content: center;
          padding: 16px 2px 24px;
          gap: 22px;
          animation: kpFadeUp 0.24s ease both;
        }
        .kp-welcome-head {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .kp-welcome-title {
          margin: 0;
          font-size: 22px;
          font-weight: 600;
          letter-spacing: -0.025em;
          color: var(--kp-text);
          overflow-wrap: anywhere;
          min-width: 0;
        }
        .kp-welcome-sub {
          margin: 0;
          font-size: 13.5px;
          line-height: 1.45;
          color: var(--kp-muted);
        }
        .kp-prompt-list {
          display: flex;
          flex-direction: column;
          border-top: 1px solid var(--kp-border);
        }
        .kp-prompt-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          width: 100%;
          background: transparent;
          border: none;
          border-bottom: 1px solid var(--kp-border);
          padding: 13px 2px;
          color: var(--kp-text-soft);
          font-family: var(--kp-font);
          font-size: 13.5px;
          font-weight: 500;
          text-align: left;
          cursor: pointer;
          transition: color 0.15s ease, padding-left 0.15s ease;
        }
        .kp-prompt-row:hover {
          color: var(--kp-text);
          padding-left: 6px;
        }
        .kp-prompt-row span {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          min-width: 0;
        }
        .kp-stream {
          display: flex;
          flex-direction: column;
          gap: 18px;
          padding-top: 6px;
        }
        .kp-msg {
          display: flex;
          flex-direction: column;
          animation: kpFadeUp 0.22s ease both;
        }
        .kp-msg.is-user { align-items: flex-end; }
        .kp-msg.is-assistant { align-items: stretch; gap: 10px; }
        .kp-user-wrap {
          display: flex;
          align-items: flex-end;
          gap: 8px;
          max-width: 88%;
        }
        .kp-user-bubble {
          background: var(--kp-surface-3);
          border: 1px solid var(--kp-border);
          color: var(--kp-text);
          border-radius: 18px 18px 6px 18px;
          padding: 9.5px 14px;
          font-size: 13.5px;
          font-weight: 500;
          line-height: 1.46;
          overflow-wrap: anywhere;
          min-width: 0;
        }
        .kp-avatar-badge {
          border-radius: 50%;
          overflow: hidden;
          flex-shrink: 0;
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border-strong);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--kp-text);
          font-weight: 700;
          letter-spacing: -0.02em;
        }
        .kp-error-box {
          background: var(--kp-danger-bg);
          border: 1px solid var(--kp-danger-border);
          color: var(--kp-danger);
          border-radius: 14px;
          padding: 11px 14px;
          font-size: 13.5px;
          line-height: 1.5;
        }
        .kp-loading-row {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 4px 0;
          color: var(--kp-muted);
          font-size: 12.5px;
          font-weight: 500;
        }
        .kp-spinner {
          width: 13px;
          height: 13px;
          border-radius: 50%;
          border: 1.8px solid var(--kp-border-strong);
          border-top-color: var(--kp-accent);
          animation: kpSpin 0.8s linear infinite;
          flex-shrink: 0;
        }
        .kp-card {
          background: var(--kp-surface);
          border: 1px solid var(--kp-border);
          border-radius: 16px;
          padding: 13px 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 0;
        }
        .kp-card-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .kp-card-title {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--kp-text-soft);
          letter-spacing: -0.01em;
        }
        .kp-card-sub {
          font-size: 11px;
          color: var(--kp-muted);
        }
        .kp-count-badge, .kp-tag {
          font-size: 10px;
          font-weight: 600;
          color: var(--kp-muted);
          background: rgba(255, 255, 255, 0.06);
          padding: 2px 8px;
          border-radius: 999px;
          flex-shrink: 0;
          white-space: nowrap;
        }
        .kp-kyc-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          color: var(--kp-accent);
          background: var(--kp-accent-soft);
          padding: 2px 8px;
          border-radius: 999px;
          white-space: nowrap;
        }
        .kp-kyc-badge.is-ok {
          color: var(--kp-green);
          background: var(--kp-green-soft);
        }
        .kp-big-num {
          font-size: 22px;
          font-weight: 700;
          color: var(--kp-text);
          letter-spacing: -0.025em;
          font-variant-numeric: tabular-nums;
          margin-top: 2px;
        }
        .kp-stat-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 8px;
        }
        .kp-stat-tile {
          background: var(--kp-surface-2);
          border: 1px solid transparent;
          border-radius: 12px;
          padding: 9px 10px;
          text-align: left;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 3px;
          font-family: var(--kp-font);
          transition: border-color 0.15s ease, background 0.15s ease;
        }
        .kp-stat-tile:hover {
          background: var(--kp-surface-3);
          border-color: var(--kp-border);
        }
        .kp-stat-label { font-size: 10.5px; color: var(--kp-muted); white-space: nowrap; }
        .kp-stat-val {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--kp-text);
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        .kp-stat-val.is-green { color: var(--kp-green); }
        .kp-stat-val.is-card { display: inline-flex; align-items: center; gap: 4px; color: var(--kp-text-soft); }
        .kp-spend-head {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
        }
        .kp-cat-list, .kp-rank-list, .kp-tx-list, .kp-brand-list, .kp-feature-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .kp-cat-item { display: flex; flex-direction: column; gap: 4px; }
        .kp-cat-row { display: flex; justify-content: space-between; font-size: 12px; }
        .kp-cat-name { color: var(--kp-text-soft); font-weight: 500; }
        .kp-cat-val { color: var(--kp-text); font-weight: 600; font-variant-numeric: tabular-nums; }
        .kp-bar-track {
          height: 4px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.06);
          overflow: hidden;
          width: 100%;
        }
        .kp-bar-track.is-thin { height: 3px; }
        .kp-bar-fill {
          height: 100%;
          border-radius: 999px;
          background: var(--kp-muted);
          transition: width 0.35s ease;
        }
        .kp-bar-fill.is-primary { background: var(--kp-accent); }
        .kp-rank-row {
          display: flex;
          flex-direction: column;
          gap: 6px;
          background: transparent;
          border: 1px solid transparent;
          border-radius: 10px;
          padding: 6px 7px;
          margin: 0 -7px;
          text-align: left;
          cursor: pointer;
          font-family: var(--kp-font);
          transition: background 0.15s ease;
        }
        .kp-rank-row:hover { background: rgba(255, 255, 255, 0.04); }
        .kp-rank-top, .kp-tx-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          width: 100%;
        }
        .kp-rank-left, .kp-tx-left, .kp-brand-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
          flex: 1;
        }
        .kp-rank-name, .kp-tx-name {
          font-size: 13px;
          font-weight: 600;
          color: var(--kp-text);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .kp-rank-amt, .kp-tx-amt {
          font-size: 13px;
          font-weight: 700;
          color: var(--kp-text);
          font-variant-numeric: tabular-nums;
          flex-shrink: 0;
        }
        .kp-tx-amt.is-in { color: var(--kp-green); }
        .kp-brand-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border);
          border-radius: 12px;
          padding: 9px 11px;
          text-align: left;
          cursor: pointer;
          width: 100%;
          font-family: var(--kp-font);
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .kp-brand-row:hover {
          background: var(--kp-surface-3);
          border-color: var(--kp-border-strong);
        }
        .kp-brand-name-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .kp-brand-name { font-size: 13px; font-weight: 600; color: var(--kp-text); }
        .kp-brand-note { font-size: 11.5px; color: var(--kp-muted); margin-top: 2px; line-height: 1.38; }
        .kp-brand-amt { font-size: 13px; font-weight: 700; color: var(--kp-text); font-variant-numeric: tabular-nums; }
        .kp-brand-chevron { color: var(--kp-muted); flex-shrink: 0; }
        .kp-feature-card {
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border);
          border-radius: 12px;
          padding: 11px 12px;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .kp-feature-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .kp-feature-name { font-size: 13.5px; font-weight: 600; color: var(--kp-text); }
        .kp-feature-desc { font-size: 12px; color: var(--kp-muted); line-height: 1.45; }
        .kp-feature-fee { font-size: 11.5px; color: var(--kp-text-soft); font-weight: 500; }
        .kp-pill-btn {
          align-self: flex-start;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: var(--kp-surface-3);
          border: 1px solid var(--kp-border);
          color: var(--kp-text);
          border-radius: 999px;
          padding: 4px 10px;
          font-size: 11px;
          font-weight: 600;
          font-family: var(--kp-font);
          cursor: pointer;
          white-space: nowrap;
        }
        .kp-prod-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 9px;
        }
        .kp-prod-grid.is-single { grid-template-columns: minmax(0, 1fr); }
        .kp-prod-card {
          display: flex;
          flex-direction: column;
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border);
          border-radius: 13px;
          text-decoration: none;
          color: inherit;
          overflow: hidden;
          transition: border-color 0.16s ease, transform 0.16s ease;
        }
        .kp-prod-card.is-single { flex-direction: row; gap: 12px; padding: 8px; }
        .kp-prod-card:hover { border-color: var(--kp-border-strong); transform: translateY(-1px); }
        .kp-prod-media {
          position: relative;
          width: 100%;
          height: 132px;
          flex-shrink: 0;
          background: var(--kp-surface-3);
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .kp-prod-media.has-img { background: var(--kp-media-bg); }
        .kp-prod-media.is-single { width: 108px; height: 108px; border-radius: 10px; }
        .kp-img-shimmer {
          position: absolute;
          inset: 0;
          background: linear-gradient(90deg, #ececef 25%, #f8f8fa 50%, #ececef 75%);
          background-size: 200% 100%;
          animation: kpShimmer 1.3s ease-in-out infinite;
        }
        .kp-prod-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          padding: 10px;
          transition: opacity 0.25s ease;
        }
        .kp-prod-store-pill {
          position: absolute;
          left: 6px;
          bottom: 6px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          background: rgba(18, 19, 23, 0.88);
          border: 1px solid var(--kp-border);
          border-radius: 999px;
          padding: 2px 7px 2px 3px;
          max-width: calc(100% - 12px);
        }
        .kp-prod-store-name {
          font-size: 10px;
          font-weight: 600;
          color: var(--kp-text);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .kp-prod-body {
          padding: 10px 11px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 6px;
          flex: 1;
          min-width: 0;
        }
        .kp-prod-body.is-single { padding: 4px 2px 4px 0; }
        .kp-prod-title {
          font-size: 12.5px;
          font-weight: 600;
          color: var(--kp-text);
          line-height: 1.32;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .kp-prod-sub {
          font-size: 11px;
          color: var(--kp-muted);
          margin-top: 3px;
          line-height: 1.32;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .kp-prod-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
        .kp-prod-price { font-size: 13px; font-weight: 700; color: var(--kp-text); font-variant-numeric: tabular-nums; }
        .kp-prod-price.is-muted { color: var(--kp-muted); }
        .kp-prod-arrow {
          width: 22px;
          height: 22px;
          border-radius: 7px;
          background: rgba(255, 255, 255, 0.06);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--kp-text-soft);
          flex-shrink: 0;
        }
        .kp-loc-tabs { display: flex; align-items: center; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
        .kp-loc-tab {
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid var(--kp-border);
          color: var(--kp-muted);
          border-radius: 999px;
          padding: 5px 10px;
          font-size: 11px;
          font-weight: 500;
          font-family: var(--kp-font);
          cursor: pointer;
          white-space: nowrap;
        }
        .kp-loc-tab.is-active {
          background: var(--kp-surface-3);
          border-color: var(--kp-border-strong);
          color: var(--kp-text);
          font-weight: 600;
        }
        .kp-loc-box {
          display: flex;
          align-items: flex-start;
          gap: 10px;
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border);
          border-radius: 12px;
          padding: 10px 11px;
        }
        .kp-loc-name-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .kp-loc-name { font-size: 13.5px; font-weight: 600; color: var(--kp-text); }
        .kp-loc-addr { font-size: 12px; color: var(--kp-text-soft); margin-top: 3px; line-height: 1.4; }
        .kp-loc-meta { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 5px; }
        .kp-loc-meta-item { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--kp-muted); }
        .kp-loc-note { font-size: 11px; color: var(--kp-muted); margin-top: 4px; line-height: 1.35; }
        .kp-map-frame {
          position: relative;
          width: 100%;
          height: 180px;
          border-radius: 12px;
          overflow: hidden;
          border: 1px solid var(--kp-border);
          background: var(--kp-surface-2);
          transition: height 0.22s ease;
        }
        .kp-map-frame.is-expanded { height: 270px; }
        .kp-map-expand {
          position: absolute;
          top: 8px;
          right: 8px;
          width: 28px;
          height: 28px;
          border-radius: 8px;
          background: rgba(18, 19, 24, 0.86);
          border: 1px solid var(--kp-border-strong);
          color: var(--kp-text);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        }
        .kp-map-actions { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
        .kp-map-btn {
          flex: 1;
          min-width: 105px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          background: var(--kp-surface-2);
          border: 1px solid var(--kp-border);
          color: var(--kp-text);
          border-radius: 10px;
          padding: 7.5px 10px;
          font-size: 11.5px;
          font-weight: 600;
          font-family: var(--kp-font);
          text-decoration: none;
          cursor: pointer;
          white-space: nowrap;
        }
        .kp-map-btn.is-copy { flex: 0 0 auto; min-width: auto; color: var(--kp-muted); }
        .kp-map-btn.is-copied { color: var(--kp-green); }
        .kp-scroll-down {
          position: absolute;
          left: 50%;
          bottom: 74px;
          transform: translateX(-50%);
          width: 28px;
          height: 28px;
          border-radius: 50%;
          background: var(--kp-surface-3);
          border: 1px solid var(--kp-border-strong);
          color: var(--kp-text);
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 12;
        }
        .kp-composer {
          width: 100%;
          margin-top: auto;
          margin-bottom: 12px;
          display: flex;
          align-items: center;
          gap: 8px;
          background: var(--kp-surface);
          border: 1px solid var(--kp-border);
          border-radius: 24px;
          padding: 6px 6px 6px 15px;
          box-sizing: border-box;
          flex-shrink: 0;
          transition: border-color 0.16s ease;
        }
        .kp-composer.is-focused { border-color: var(--kp-border-strong); }
        .kp-composer-input {
          flex: 1;
          height: 34px;
          background: transparent;
          border: none;
          outline: none;
          box-shadow: none;
          color: var(--kp-text);
          font-size: 14px;
          padding: 0;
          min-width: 0;
          font-family: var(--kp-font);
        }
        .kp-send-btn {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: none;
          outline: none;
          background: var(--kp-surface-3);
          color: var(--kp-muted);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: default;
          flex-shrink: 0;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .kp-send-btn.is-ready {
          background: var(--kp-text);
          color: var(--kp-bg);
          cursor: pointer;
        }
      `}</style>

      <div ref={scrollAreaRef} onScroll={handleScroll} className="kp-scroll hide-scrollbar">
        {messages.length === 0 ? (
          <div className="kp-welcome">
            <div className="kp-welcome-head">
              <h2 className="kp-welcome-title">Olá, {firstName}</h2>
              <p className="kp-welcome-sub">
                Consulte sua conta, busque produtos com fotos ou localize lojas no mapa.
              </p>
            </div>

            <div className="kp-prompt-list">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="kp-prompt-row"
                  onClick={() => sendMessage(item.prompt)}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight size={14} style={{ flexShrink: 0, opacity: 0.65 }} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="kp-stream">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`kp-msg ${m.role === 'user' ? 'is-user' : 'is-assistant'}`}
                ref={(node) => {
                  if (node) msgNodesRef.current.set(m.id, node);
                  else msgNodesRef.current.delete(m.id);
                }}
              >
                {m.role === 'user' ? (
                  <div className="kp-user-wrap">
                    <div className="kp-user-bubble">{m.content}</div>
                    <UserAvatarBadge avatarUrl={avatarUrl} fullName={fullName} username={username} size={26} />
                  </div>
                ) : (
                  <>
                    {m.widgets && m.widgets.map((w, idx) => renderWidget(w, idx))}
                    {m.content &&
                      (m.error ? (
                        <div className="kp-error-box">{m.content}</div>
                      ) : (
                        <MarkdownContent content={m.content} />
                      ))}
                  </>
                )}
              </div>
            ))}

            {loading && (
              <div className="kp-loading-row">
                <span className="kp-spinner" />
                <span>Processando…</span>
              </div>
            )}
          </div>
        )}
      </div>

      {showScrollDown && (
        <button type="button" onClick={scrollToBottom} aria-label="Ir para o final" className="kp-scroll-down">
          <ArrowDown size={13} />
        </button>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className={`kp-composer ${composerFocused ? 'is-focused' : ''}`}
      >
        <input
          type="text"
          className="raw-input kp-composer-input"
          value={input}
          onFocus={() => setComposerFocused(true)}
          onBlur={() => setComposerFocused(false)}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Pergunte sobre sua conta, produtos ou lojas..."
          disabled={loading}
        />
        <button
          type="submit"
          disabled={!canSend}
          className={`kp-send-btn ${canSend ? 'is-ready' : ''}`}
          aria-label="Enviar mensagem"
        >
          <ArrowUp size={15} strokeWidth={2.4} />
        </button>
      </form>
    </div>
  );
};
