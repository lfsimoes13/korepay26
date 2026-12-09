import { resolveLiquidityPolicy, DEFAULT_LIQUIDITY_POLICY } from '../src/utils/liquidityPolicy.js';
/**
 * Platform Settings Service
 * Persiste regras de taxas, tesouraria e limites sem exigir migração SQL manual,
 * usando uma entrada de auditoria dedicada no Supabase + cache em memória (30s).
 */

import { createJournalEntry, isSupabaseConfigured } from './ledger-service.js';

export interface FeeRule {
  enabled: boolean;
  type: 'percent' | 'fixed' | 'percent_or_min';
  value: number;
  minUsd: number;
  label: string;
}

export interface CustomFeeRule {
  id: string;
  name: string;
  scope: string;
  type: 'percent' | 'fixed';
  value: number;
  enabled: boolean;
}

export interface ClientFeeOverride {
  cardFeePct?: number | null;
  withdrawalFeePct?: number | null;
  withdrawalMinUsd?: number | null;
  note?: string;
}

export interface MetricsConfig {
  monthlyFixedCostUsd: number;
  interchangeRatePct: number;
  costPerCardIssuedUsd: number;
  costPerKycUsd: number;
  variableGasCostPct: number;
}

export interface PlatformSettings {
  fees: {
    cardPurchase: FeeRule;
    withdrawal: FeeRule;
    cardIssuance: FeeRule;
    custom: CustomFeeRule[];
  };
  treasury: {
    autopilotEnabled: boolean;
    minWithdrawalReservePct: number;
    authorizedWithdrawalReservePct: number;
    idealWithdrawalReservePct: number;
    collateralTargetMultiple: number;
    baseRefillTriggerUsd: number;
    baseRefillAmountUsd: number;
    baseRefillDailyCapUsd: number;
    solGasTrigger: number;
    trxGasTrigger: number;
  };
  limits: {
    defaultCardLimitUsd: number;
    minWithdrawalUsd: number;
    maxWithdrawalUsd: number;
  };
  metricsConfig: MetricsConfig;
  clientFeeOverrides: Record<string, ClientFeeOverride>;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  fees: {
    cardPurchase: {
      enabled: true,
      type: 'percent',
      value: 3.0,
      minUsd: 0,
      label: 'Compra no Cartão Visa'
    },
    withdrawal: {
      enabled: true,
      type: 'percent_or_min',
      value: 1.0,
      minUsd: 3.5,
      label: 'Saque On-Chain (TRON / Solana)'
    },
    cardIssuance: {
      enabled: false,
      type: 'fixed',
      value: 0,
      minUsd: 0,
      label: 'Emissão de Cartão'
    },
    custom: []
  },
  treasury: {
    autopilotEnabled: true,
    ...DEFAULT_LIQUIDITY_POLICY,
    solGasTrigger: 0.05,
    trxGasTrigger: 60
  },
  limits: {
    defaultCardLimitUsd: 2500,
    minWithdrawalUsd: 5,
    maxWithdrawalUsd: 50000
  },
  metricsConfig: {
    monthlyFixedCostUsd: 15000,
    interchangeRatePct: 1.5,
    costPerCardIssuedUsd: 5,
    costPerKycUsd: 2,
    variableGasCostPct: 0.25
  },
  clientFeeOverrides: {}
};

const SETTINGS_PREFIX = '[PLATFORM_SETTINGS_JSON]';
let cachedSettings: PlatformSettings | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 30_000;

function mergeSettings(partial: any): PlatformSettings {
  const src = partial && typeof partial === 'object' ? partial : {};
  return {
    fees: {
      cardPurchase: { ...DEFAULT_PLATFORM_SETTINGS.fees.cardPurchase, ...(src.fees?.cardPurchase || {}) },
      withdrawal: { ...DEFAULT_PLATFORM_SETTINGS.fees.withdrawal, ...(src.fees?.withdrawal || {}) },
      cardIssuance: { ...DEFAULT_PLATFORM_SETTINGS.fees.cardIssuance, ...(src.fees?.cardIssuance || {}) },
      custom: Array.isArray(src.fees?.custom) ? src.fees.custom : []
    },
    treasury: { ...DEFAULT_PLATFORM_SETTINGS.treasury, ...(src.treasury || {}), ...resolveLiquidityPolicy(src.treasury || {}) },
    limits: { ...DEFAULT_PLATFORM_SETTINGS.limits, ...(src.limits || {}) },
    metricsConfig: { ...DEFAULT_PLATFORM_SETTINGS.metricsConfig, ...(src.metricsConfig || {}) },
    clientFeeOverrides: (src.clientFeeOverrides && typeof src.clientFeeOverrides === 'object') ? src.clientFeeOverrides : {},
    updatedAt: src.updatedAt,
    updatedBy: src.updatedBy
  };
}

export async function getPlatformSettings(forceRefresh = false, strict = false): Promise<PlatformSettings> {
  if (!forceRefresh && cachedSettings && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedSettings;
  }

  if (!isSupabaseConfigured()) {
    if (strict) throw new Error("Configuração de tesouraria indisponível.");
    cachedSettings = DEFAULT_PLATFORM_SETTINGS;
    cachedAt = Date.now();
    return cachedSettings;
  }

  try {
    const SUPABASE_URL = process.env.SUPABASE_URL || '';
    const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/journal_entries?description=like.${encodeURIComponent(SETTINGS_PREFIX + '*')}&order=timestamp.desc&limit=1`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        }
      }
    );
    if (!res.ok && strict) throw new Error("Falha ao ler política de tesouraria.");
    if (res.ok) {
      const rows: any[] = await res.json();
      if (rows.length > 0 && typeof rows[0].description === 'string') {
        const rawJson = rows[0].description.slice(SETTINGS_PREFIX.length).trim();
        const parsed = JSON.parse(rawJson);
        cachedSettings = mergeSettings(parsed);
        cachedAt = Date.now();
        return cachedSettings;
      }
    }
  } catch (err) {
    if (strict) throw err;
    console.warn('[settings-service] Fallback para defaults:', err);
  }

  cachedSettings = DEFAULT_PLATFORM_SETTINGS;
  cachedAt = Date.now();
  return cachedSettings;
}

export async function savePlatformSettings(
  incoming: Partial<PlatformSettings>,
  updatedBy = 'admin'
): Promise<PlatformSettings> {
  const merged = mergeSettings(incoming);

  // Travas de sanidade anti-erro de digitação
  merged.fees.cardPurchase.value = Math.min(10, Math.max(0, Number(merged.fees.cardPurchase.value) || 0));
  merged.fees.cardPurchase.minUsd = Math.min(50, Math.max(0, Number(merged.fees.cardPurchase.minUsd) || 0));
  merged.fees.withdrawal.value = Math.min(10, Math.max(0, Number(merged.fees.withdrawal.value) || 0));
  merged.fees.withdrawal.minUsd = Math.min(50, Math.max(0, Number(merged.fees.withdrawal.minUsd) || 0));
  merged.fees.cardIssuance.value = Math.min(200, Math.max(0, Number(merged.fees.cardIssuance.value) || 0));

  Object.assign(merged.treasury, resolveLiquidityPolicy(merged.treasury));
  merged.treasury.minWithdrawalReservePct = Math.min(100, Math.max(10, Number(merged.treasury.minWithdrawalReservePct) || 30));
  merged.treasury.baseRefillTriggerUsd = Math.min(50000, Math.max(50, Number(merged.treasury.baseRefillTriggerUsd) || 500));
  merged.treasury.baseRefillAmountUsd = Math.min(20000, Math.max(50, Number(merged.treasury.baseRefillAmountUsd) || 400));
  merged.treasury.baseRefillDailyCapUsd = Math.min(100000, Math.max(100, Number(merged.treasury.baseRefillDailyCapUsd) || 2500));
  merged.treasury.solGasTrigger = Math.min(2, Math.max(0.01, Number(merged.treasury.solGasTrigger) || 0.05));
  merged.treasury.trxGasTrigger = Math.min(1000, Math.max(15, Number(merged.treasury.trxGasTrigger) || 60));

  merged.limits.defaultCardLimitUsd = Math.min(100000, Math.max(100, Number(merged.limits.defaultCardLimitUsd) || 2500));
  merged.limits.minWithdrawalUsd = Math.min(1000, Math.max(1, Number(merged.limits.minWithdrawalUsd) || 5));
  merged.limits.maxWithdrawalUsd = Math.min(500000, Math.max(10, Number(merged.limits.maxWithdrawalUsd) || 50000));

  merged.updatedAt = new Date().toISOString();
  merged.updatedBy = updatedBy;

  if (isSupabaseConfigured()) {
    await createJournalEntry(
      `${SETTINGS_PREFIX}${JSON.stringify(merged)}`,
      [{ accountId: 'treasury', book: 'treasury_cash', amount: 0 }],
      `platform_settings_${Date.now()}`
    );
  }

  cachedSettings = merged;
  cachedAt = Date.now();
  return merged;
}
