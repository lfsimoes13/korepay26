import React, { useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, X } from 'lucide-react';
import type { Transaction } from '../types';
import {
  computePeriodInsights,
  type InsightCategoryName,
  type InsightPeriodDays,
} from '../utils/financialInsights';
import { MerchantAvatar } from './MerchantAvatar';

interface InsightsPanelProps {
  transactions: Transaction[];
  displayCurrency: 'USD' | 'BRL';
  usdBrlRate: number;
}

const PERIOD_OPTIONS: Array<{ id: InsightPeriodDays; label: string }> = [
  { id: 7, label: '7 dias' },
  { id: 30, label: '30 dias' },
  { id: 90, label: '90 dias' },
  { id: 365, label: '1 ano' },
];

function formatMoney(amountUsd: number, currency: 'USD' | 'BRL', rate: number, signedPlus = false): string {
  const val = currency === 'BRL' ? amountUsd * rate : amountUsd;
  const formatted = val.toLocaleString(currency === 'BRL' ? 'pt-BR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = signedPlus && val > 0 ? '+' : '';
  return currency === 'BRL' ? `${prefix}R$ ${formatted}` : `${prefix}$${formatted}`;
}

function buildSmoothAreaPaths(values: number[], width: number, height: number, padY = 14) {
  const maxVal = Math.max(...values, 1);
  const minVal = 0;
  const n = Math.max(2, values.length);
  const innerH = height - padY * 2;
  const points = values.map((v, idx) => {
    const x = (idx / (n - 1)) * width;
    const norm = (v - minVal) / (maxVal - minVal || 1);
    const y = height - padY - norm * innerH;
    return { x, y };
  });

  if (points.length === 0) return { linePath: '', areaPath: '', points: [] as Array<{ x: number; y: number }> };

  let linePath = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    linePath += ` C ${cx.toFixed(2)} ${p0.y.toFixed(2)}, ${cx.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
  }

  const areaPath = `${linePath} L ${width.toFixed(2)} ${height.toFixed(2)} L 0 ${height.toFixed(2)} Z`;
  return { linePath, areaPath, points };
}

function formatCompactDate(ts: number): string {
  return new Date(ts).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).replace(/\./g, '').replace(/\s+de\s+/i, ' ');
}

export const InsightsPanel: React.FC<InsightsPanelProps> = ({
  transactions,
  displayCurrency,
  usdBrlRate,
}) => {
  const [periodDays, setPeriodDays] = useState<InsightPeriodDays>(30);
  const [activeBucketIdx, setActiveBucketIdx] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<InsightCategoryName | null>(null);
  const [expandedMerchantKey, setExpandedMerchantKey] = useState<string | null>(null);
  const [showAllMerchants, setShowAllMerchants] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const insights = useMemo(
    () => computePeriodInsights(transactions, periodDays),
    [transactions, periodDays]
  );

  const chartW = 340;
  const chartH = 148;
  const { linePath, areaPath, points } = useMemo(
    () => buildSmoothAreaPaths(insights.series, chartW, chartH),
    [insights.series]
  );

  const activeBucket = activeBucketIdx !== null ? insights.seriesBuckets[activeBucketIdx] || null : null;
  const activePoint = activeBucketIdx !== null ? points[activeBucketIdx] || null : null;

  const updateScrubberFromClientX = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || insights.seriesBuckets.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (insights.seriesBuckets.length - 1));
    setActiveBucketIdx(idx);
  };

  const filteredMerchants = useMemo(() => {
    if (!selectedCategory) return insights.merchants;
    return insights.merchants.filter((m) => m.category === selectedCategory);
  }, [insights.merchants, selectedCategory]);

  const visibleMerchants = showAllMerchants ? filteredMerchants : filteredMerchants.slice(0, 6);
  const selectedCategoryObj = selectedCategory
    ? insights.categories.find((c) => c.name === selectedCategory) || null
    : null;

  const donutRadius = 32;
  const donutCirc = 2 * Math.PI * donutRadius;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingBottom: 112 }}>
      {/* Period Selector Pills */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: '#141417',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 14,
          padding: 4,
          gap: 4,
        }}
      >
        {PERIOD_OPTIONS.map((opt) => {
          const active = periodDays === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setPeriodDays(opt.id);
                setActiveBucketIdx(null);
                setExpandedMerchantKey(null);
              }}
              style={{
                flex: 1,
                height: 32,
                borderRadius: 10,
                border: 'none',
                background: active ? '#27272A' : 'transparent',
                color: active ? '#FAFAFA' : '#71717A',
                fontSize: 12.5,
                fontWeight: active ? 600 : 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              {opt.label}
            </button>
          );
        })}
        <div
          style={{
            width: 30,
            height: 30,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#71717A',
            flexShrink: 0,
          }}
          title="Período selecionado"
        >
          <Calendar size={15} />
        </div>
      </div>

      {/* Hero Metric + Interactive Area Chart */}
      <div
        style={{
          background: '#141417',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 20,
          padding: '18px 16px 14px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
          <div style={{ fontSize: 12.5, color: '#8C929C', fontWeight: 500 }}>
            {activeBucket ? `Acumulado até ${activeBucket.dateLabel}` : 'Consumo no período'}
          </div>
          {activeBucket ? (
            <button
              type="button"
              onClick={() => setActiveBucketIdx(null)}
              style={{
                background: 'rgba(255,255,255,0.06)',
                border: 'none',
                borderRadius: 999,
                padding: '2px 8px',
                color: '#A1A1AA',
                fontSize: 11,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Limpar ponto
            </button>
          ) : insights.txCount > 0 ? (
            <span style={{ fontSize: 11, color: '#52525B' }}>Toque na curva para explorar</span>
          ) : null}
        </div>

        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              color: '#FAFAFA',
              letterSpacing: '-0.03em',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatMoney(
              activeBucket ? activeBucket.cumulativeUsd : insights.totalSpentUsd,
              displayCurrency,
              usdBrlRate
            )}
          </div>
          {activeBucket && activeBucket.bucketSpendUsd > 0 && (
            <span style={{ fontSize: 12, color: '#FF8E53', fontWeight: 600 }}>
              {formatMoney(activeBucket.bucketSpendUsd, displayCurrency, usdBrlRate, true)} neste trecho
            </span>
          )}
        </div>

        {/* Active Bucket Store Icons Strip */}
        {activeBucket && activeBucket.topMerchants.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 10,
              padding: '7px 10px',
              background: '#1B1C20',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            {activeBucket.topMerchants.map((bm) => (
              <div
                key={bm.key}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: '#E4E4E7' }}
              >
                <MerchantAvatar description={bm.sampleDescription} size={20} />
                <span style={{ fontWeight: 600 }}>{bm.displayName}</span>
                <span style={{ color: '#8C929C', fontVariantNumeric: 'tabular-nums' }}>
                  {formatMoney(bm.amountUsd, displayCurrency, usdBrlRate)}
                </span>
              </div>
            ))}
          </div>
        )}

        {insights.txCount === 0 && (
          <div style={{ fontSize: 12, color: '#71717A', marginTop: -4, marginBottom: 10 }}>
            Nenhuma movimentação registrada neste período.
          </div>
        )}

        {/* SVG Smooth Curve (interactive pointer scrubber) */}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${chartW} ${chartH}`}
          onPointerDown={(e) => updateScrubberFromClientX(e.clientX)}
          onPointerMove={(e) => {
            if (e.buttons === 1 || e.pointerType === 'mouse' || e.pointerType === 'touch') {
              updateScrubberFromClientX(e.clientX);
            }
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse') setActiveBucketIdx(null);
          }}
          style={{
            width: '100%',
            height: 146,
            display: 'block',
            overflow: 'visible',
            cursor: 'crosshair',
            touchAction: 'pan-y',
          }}
        >
          <defs>
            <linearGradient id="kpInsightAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#D4D4D8" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#D4D4D8" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0.18, 0.5, 0.82].map((r) => (
            <line
              key={r}
              x1={0}
              x2={chartW}
              y1={chartH * r}
              y2={chartH * r}
              stroke="rgba(255,255,255,0.08)"
              strokeDasharray="4 4"
              strokeWidth={1}
            />
          ))}

          {areaPath && <path d={areaPath} fill="url(#kpInsightAreaGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#E4E4E7"
              strokeWidth={2.6}
              strokeLinecap="round"
            />
          )}

          {activePoint && (
            <>
              <line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={6}
                y2={chartH - 4}
                stroke="#FF6B2B"
                strokeDasharray="3 3"
                strokeWidth={1.3}
                opacity={0.75}
              />
              <circle cx={activePoint.x} cy={activePoint.y} r={8} fill="rgba(255, 107, 43, 0.25)" />
              <circle
                cx={activePoint.x}
                cy={activePoint.y}
                r={4.5}
                fill="#FF6B2B"
                stroke="#141417"
                strokeWidth={2}
              />
            </>
          )}
        </svg>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            marginTop: 8,
            fontSize: 11,
            color: '#71717A',
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {insights.xLabels.map((lbl, idx) => (
            <span key={idx}>{lbl}</span>
          ))}
        </div>
      </div>

      {/* 2x2 KPI Bento Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div
          style={{
            background: '#171717',
            border: '1px solid #262626',
            borderRadius: 16,
            padding: '14px 14px',
          }}
        >
          <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 6 }}>Entradas</div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 700,
              color: '#34D399',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatMoney(insights.totalInUsd, displayCurrency, usdBrlRate, true)}
          </div>
        </div>

        <div
          style={{
            background: '#171717',
            border: '1px solid #262626',
            borderRadius: 16,
            padding: '14px 14px',
          }}
        >
          <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 6 }}>Saídas</div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 700,
              color: '#FAFAFA',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatMoney(insights.totalSpentUsd, displayCurrency, usdBrlRate)}
          </div>
        </div>

        <div
          style={{
            background: '#171717',
            border: '1px solid #262626',
            borderRadius: 16,
            padding: '14px 14px',
          }}
        >
          <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 6 }}>Média diária</div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 700,
              color: '#FAFAFA',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatMoney(insights.dailyAvgUsd, displayCurrency, usdBrlRate)}
          </div>
        </div>

        <div
          style={{
            background: '#171717',
            border: '1px solid #262626',
            borderRadius: 16,
            padding: '14px 14px',
          }}
        >
          <div style={{ fontSize: 12, color: '#8C929C', marginBottom: 6 }}>Transações</div>
          <div
            style={{
              fontSize: 17,
              fontWeight: 700,
              color: '#FAFAFA',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {insights.txCount}
          </div>
        </div>
      </div>

      {/* Gastos por categoria (Donut interativo + filtro) */}
      <div
        style={{
          background: '#141417',
          border: '1px solid rgba(255, 255, 255, 0.07)',
          borderRadius: 20,
          padding: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, gap: 8 }}>
          <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>
            Gastos por categoria
          </div>
          {selectedCategory ? (
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                background: 'rgba(255, 107, 43, 0.14)',
                border: '1px solid rgba(255, 107, 43, 0.32)',
                borderRadius: 999,
                padding: '3px 9px',
                fontSize: 11.5,
                fontWeight: 600,
                color: '#FF8E53',
                cursor: 'pointer',
              }}
            >
              <span>{selectedCategory}</span>
              <X size={12} />
            </button>
          ) : insights.totalSpentUsd > 0 ? (
            <span style={{ fontSize: 11, color: '#71717A' }}>Toque para filtrar lojas</span>
          ) : null}
        </div>

        {insights.totalSpentUsd <= 0 ? (
          <div style={{ fontSize: 12.5, color: '#71717A', padding: '10px 0' }}>
            Sem saídas registradas nos últimos {periodDays} dias.
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {/* Interactive SVG Donut Chart */}
            <div style={{ position: 'relative', width: 98, height: 98, flexShrink: 0 }}>
              <svg width={98} height={98} viewBox="0 0 98 98" style={{ transform: 'rotate(-90deg)' }}>
                <circle
                  cx={49}
                  cy={49}
                  r={donutRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.06)"
                  strokeWidth={12}
                />
                {(() => {
                  let offset = 0;
                  return insights.categories.map((cat) => {
                    const segLen = (cat.pct / 100) * donutCirc;
                    const gap = insights.categories.filter((c) => c.pct > 0).length > 1 ? 2.5 : 0;
                    const dash = Math.max(0, segLen - gap);
                    const isSelected = selectedCategory === cat.name;
                    const dimmed = selectedCategory !== null && !isSelected;
                    const el = (
                      <circle
                        key={cat.name}
                        cx={49}
                        cy={49}
                        r={donutRadius}
                        fill="none"
                        stroke={isSelected ? '#FF6B2B' : cat.color}
                        strokeWidth={isSelected ? 14 : 12}
                        strokeDasharray={`${dash} ${donutCirc}`}
                        strokeDashoffset={-offset}
                        opacity={dimmed ? 0.25 : 1}
                        style={{ cursor: 'pointer', transition: 'all 0.18s ease' }}
                        onClick={() =>
                          setSelectedCategory((prev) => (prev === cat.name ? null : cat.name))
                        }
                      />
                    );
                    offset += segLen;
                    return el;
                  });
                })()}
              </svg>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  pointerEvents: 'none',
                  textAlign: 'center',
                  padding: 8,
                }}
              >
                <span style={{ fontSize: 10, color: '#8C929C', lineHeight: 1.1 }}>
                  {selectedCategoryObj ? `${selectedCategoryObj.pct}%` : 'Total'}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#FAFAFA',
                    fontVariantNumeric: 'tabular-nums',
                    marginTop: 2,
                  }}
                >
                  {formatMoney(
                    selectedCategoryObj ? selectedCategoryObj.amountUsd : insights.totalSpentUsd,
                    displayCurrency,
                    usdBrlRate
                  )}
                </span>
              </div>
            </div>

            {/* Clickable Category Breakdown List */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
              {insights.categories.map((cat) => {
                const isSelected = selectedCategory === cat.name;
                const dimmed = selectedCategory !== null && !isSelected;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() =>
                      setSelectedCategory((prev) => (prev === cat.name ? null : cat.name))
                    }
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 12.5,
                      padding: '5px 8px',
                      borderRadius: 10,
                      border: isSelected ? '1px solid rgba(255, 107, 43, 0.35)' : '1px solid transparent',
                      background: isSelected ? 'rgba(255, 107, 43, 0.1)' : 'transparent',
                      opacity: dimmed ? 0.45 : 1,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: isSelected ? '#FF6B2B' : cat.color,
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          color: isSelected ? '#FAFAFA' : '#D4D4D8',
                          fontWeight: isSelected ? 600 : 500,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {cat.name}
                      </span>
                    </div>
                    <span style={{ color: '#FAFAFA', fontWeight: 600, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {cat.pct}%
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Principais estabelecimentos com ícones reais + detalhamento expansível */}
      {filteredMerchants.length > 0 && (
        <div
          style={{
            background: '#141417',
            border: '1px solid rgba(255, 255, 255, 0.07)',
            borderRadius: 20,
            padding: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 8 }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA' }}>
              {selectedCategory ? `Lojas em ${selectedCategory}` : 'Principais estabelecimentos'}
            </div>
            <span style={{ fontSize: 11.5, color: '#71717A', fontWeight: 500 }}>
              {filteredMerchants.length} {filteredMerchants.length === 1 ? 'local' : 'locais'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {visibleMerchants.map((m, idx) => {
              const isExpanded = expandedMerchantKey === m.key;
              const maxMerchantUsd = Math.max(filteredMerchants[0]?.totalUsd || 1, 1);
              const barPct = Math.max(6, Math.round((m.totalUsd / maxMerchantUsd) * 100));

              return (
                <div
                  key={m.key}
                  style={{
                    background: isExpanded ? '#1B1C20' : '#18191D',
                    border: isExpanded ? '1px solid rgba(255, 107, 43, 0.28)' : '1px solid rgba(255,255,255,0.05)',
                    borderRadius: 15,
                    overflow: 'hidden',
                    transition: 'border-color 0.15s ease, background 0.15s ease',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedMerchantKey((prev) => (prev === m.key ? null : m.key))}
                    style={{
                      width: '100%',
                      padding: '11px 12px',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                        <MerchantAvatar description={m.sampleDescription} size={36} />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 600,
                              color: '#FAFAFA',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {m.displayName}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#8C929C', marginTop: 1 }}>
                            {m.category} · {m.count} {m.count === 1 ? 'compra' : 'compras'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div
                            style={{
                              fontSize: 13.5,
                              fontWeight: 700,
                              color: '#FAFAFA',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {formatMoney(m.totalUsd, displayCurrency, usdBrlRate)}
                          </div>
                          <div style={{ fontSize: 11, color: '#71717A', fontVariantNumeric: 'tabular-nums' }}>
                            {m.pctOfTotal}% dos gastos
                          </div>
                        </div>
                        {isExpanded ? (
                          <ChevronUp size={15} color="#FF8E53" />
                        ) : (
                          <ChevronDown size={15} color="#71717A" />
                        )}
                      </div>
                    </div>

                    {/* Barra proporcional do estabelecimento */}
                    <div
                      style={{
                        width: '100%',
                        height: 4,
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.06)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${barPct}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: idx === 0 || isExpanded ? '#FF6B2B' : '#71717A',
                          transition: 'width 0.25s ease',
                        }}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      style={{
                        borderTop: '1px solid rgba(255,255,255,0.06)',
                        padding: '8px 12px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 7,
                      }}
                    >
                      {m.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            fontSize: 12,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                color: '#D4D4D8',
                                fontWeight: 500,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {tx.description}
                            </div>
                            <div style={{ fontSize: 11, color: '#71717A' }}>
                              {formatCompactDate(tx.timestamp)}
                              {tx.cardLast4 ? ` · Visa •••• ${tx.cardLast4}` : ''}
                            </div>
                          </div>
                          <span
                            style={{
                              color: '#FAFAFA',
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                              flexShrink: 0,
                            }}
                          >
                            {formatMoney(tx.amountUsd, displayCurrency, usdBrlRate)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {filteredMerchants.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllMerchants((v) => !v)}
              style={{
                width: '100%',
                marginTop: 10,
                padding: '9px 12px',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 12,
                color: '#D4D4D8',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {showAllMerchants ? 'Mostrar menos' : `Ver todos (${filteredMerchants.length})`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
