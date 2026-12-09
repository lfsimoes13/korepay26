/**
 * KorePay — Clean Domain Types
 * Replacing all MockWallet/MockTransaction with real API-driven types.
 */

export interface AppUser {
  /** Privy user ID */
  userId: string;
  /** User email */
  email: string;
  /** Solana deposit address (unique per user, generated server-side or from Privy embedded wallet) */
  solanaAddress: string;
  /** TRON TRC-20 deposit address (unique per user, generated deterministically) */
  tronAddress?: string;
  /** Optional Instagram-style chosen @username handle */
  username?: string;
  /** Optional user full name */
  fullName?: string;
  /** Whether the user has registered a trusted device passkey */
  hasPasskey?: boolean;
  /** Whether the user has accepted the Rain International Consumer User Agreements */
  agreementsAccepted?: boolean;
}

export interface LedgerBalance {
  available: number;
  pending: number;
  total: number;
}

export interface Transaction {
  id: string;
  timestamp: number;
  description: string;
  /** Positive = credit (deposit), Negative = debit (withdraw/fee/card), 0 = declined/not charged */
  impact: number;
  kind?: 'card_expense' | 'card_settled' | 'card_declined' | 'card_reversal' | 'card_refund' | 'deposit' | 'withdraw' | 'fee' | 'adjustment';
  status?: 'APPROVED' | 'HOLD' | 'SETTLED' | 'DECLINED' | 'REVERSED' | 'REFUNDED' | 'COMPLETED';
  subtitle?: string;
  badge?: string;
  displayAmount?: number;
  localAmount?: number;
  localCurrency?: string;
  externalTxId?: string;
  /** Merchant base USD amount or net withdrawal amount before fee */
  baseAmountUsd?: number;
  /** Operational / FX / network fee in USD */
  feeUsd?: number;
  /** Implied exchange rate (e.g. BRL per 1 USD) */
  exchangeRate?: number;
  merchantCity?: string;
  merchantCountry?: string;
  merchantCategory?: string;
  authorizationMethod?: string;
  cardLast4?: string;
  cardId?: string;
  authorizedAt?: string;
  settledAt?: string;
  network?: string;
  recipientAddress?: string;
  explorerUrl?: string;
  rawDescription?: string;
  details?: any[];
}

export interface LedgerData {
  balance: LedgerBalance;
  transactions: Transaction[];
}
