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
  /** Positive = credit (deposit), Negative = debit (withdraw/fee/card) */
  impact: number;
  details?: any[];
}

export interface LedgerData {
  balance: LedgerBalance;
  transactions: Transaction[];
}
