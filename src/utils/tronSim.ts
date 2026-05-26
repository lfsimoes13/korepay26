/**
 * Multi-Chain and Privy Simulation Utilities
 * Provides local-storage persistent state for a mock TRON, Solana, and Base blockchain environment.
 * Perfect for zero-setup, instant testing with multi-chain balances and transaction records.
 */

export interface MockTransaction {
  hash: string;
  from: string;
  to: string;
  amount: number;
  token: 'USDT' | 'TRX' | 'SOL' | 'ETH';
  chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM';
  timestamp: number;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  fee: number;
  description?: string;
}

export interface MockWallet {
  address: string; // TRON Address
  privateKey: string; // TRON PrivateKey
  trxBalance: number;
  usdtBalance: number;
  
  solAddress: string;
  solPrivateKey: string;
  solBalance: number;
  usdtSolBalance: number;
  
  baseAddress: string;
  basePrivateKey: string;
  ethBalance: number; // Base Native ETH
  usdtBaseBalance: number; // Base USDT
  
  ethMainnetBalance: number; // Ethereum Mainnet Native ETH
  usdtEthBalance: number; // Ethereum Mainnet USDT
  
  email?: string;
  googleUser?: string;
}

// Generate a valid-looking TRON address (starts with 'T', 34 characters)
export const generateTronAddress = (): string => {
  const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; // Base58 alphabet
  let result = 'T';
  for (let i = 0; i < 33; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

// Generate a valid-looking Solana address (Base58, 44 characters)
export const generateSolanaAddress = (): string => {
  const chars = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let result = '';
  for (let i = 0; i < 44; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

// Generate a valid-looking EVM/Base address (starts with '0x', 40 hex characters)
export const generateBaseAddress = (): string => {
  const chars = '0123456789abcdef';
  let result = '0x';
  for (let i = 0; i < 40; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

// Generate a mock private key (64 hex characters)
export const generatePrivateKey = (): string => {
  const hex = '0123456789abcdef';
  let result = '';
  for (let i = 0; i < 64; i++) {
    result += hex.charAt(Math.floor(Math.random() * hex.length));
  }
  return result;
};

const STORAGE_KEYS = {
  WALLETS: 'veloce_tron_wallets',
  ACTIVE_WALLET: 'veloce_tron_active_wallet',
  TRANSACTIONS: 'veloce_tron_transactions',
  LOGGED_IN_USER: 'veloce_tron_user',
};

// Default seed wallets to make the mock environment feel alive
const DEFAULT_WALLETS: MockWallet[] = [
  {
    address: 'TYsN6W2P4k9d6M8z1A2B3C4D5E6F7G8H9I',
    privateKey: generatePrivateKey(),
    trxBalance: 120.5,
    usdtBalance: 5400.0,
    
    solAddress: '8SolW6P4k9d6M8z1A2B3C4D5E6F7G8H9I0J1K2L3M4N',
    solPrivateKey: generatePrivateKey(),
    solBalance: 4.8,
    usdtSolBalance: 2400.0,
    
    baseAddress: '0x3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d',
    basePrivateKey: generatePrivateKey(),
    ethBalance: 0.75,
    usdtBaseBalance: 1800.0,
    ethMainnetBalance: 0.15,
    usdtEthBalance: 950.00,
    
    email: 'suporte@velocebank.com',
  },
  {
    address: 'TBx3b4c5d6e7f8g9h0i1j2k3l4m5n6o7p8',
    privateKey: generatePrivateKey(),
    trxBalance: 45.0,
    usdtBalance: 150.0,
    
    solAddress: '5K2L3M4N8SolW6P4k9d6M8z1A2B3C4D5E6F7G8H9I0J',
    solPrivateKey: generatePrivateKey(),
    solBalance: 1.2,
    usdtSolBalance: 100.0,
    
    baseAddress: '0x7e8f9a0b1c2d3c4d5e6f7a8b9c0d1e2f3a4b5c6d',
    basePrivateKey: generatePrivateKey(),
    ethBalance: 0.12,
    usdtBaseBalance: 50.0,
    ethMainnetBalance: 0.02,
    usdtEthBalance: 300.00,
    
    email: 'amigo@tron.org',
  },
];

export const getStoredWallets = (): MockWallet[] => {
  const stored = localStorage.getItem(STORAGE_KEYS.WALLETS);
  if (!stored) {
    localStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(DEFAULT_WALLETS));
    return DEFAULT_WALLETS;
  }
  
  try {
    const wallets = JSON.parse(stored) as MockWallet[];
    let modified = false;
    
    const polyfilled = wallets.map(w => {
      let changed = false;
      if (w.solAddress === undefined || w.solPrivateKey === undefined || w.solBalance === undefined || w.usdtSolBalance === undefined) {
        w.solAddress = w.solAddress || '8SolW6P4k9d6M8z1A2B3C4D5E6F7G8H9I0J1K2L3M4N';
        w.solPrivateKey = w.solPrivateKey || generatePrivateKey();
        w.solBalance = w.solBalance === undefined ? 1.25 : w.solBalance;
        w.usdtSolBalance = w.usdtSolBalance === undefined ? 1500.0 : w.usdtSolBalance;
        changed = true;
      }
      if (w.baseAddress === undefined || w.basePrivateKey === undefined || w.ethBalance === undefined || w.usdtBaseBalance === undefined) {
        w.baseAddress = w.baseAddress || '0x' + w.privateKey.substring(0, 40);
        w.basePrivateKey = w.basePrivateKey || generatePrivateKey();
        w.ethBalance = w.ethBalance === undefined ? 0.085 : w.ethBalance;
        w.usdtBaseBalance = w.usdtBaseBalance === undefined ? 2200.0 : w.usdtBaseBalance;
        changed = true;
      }
      if (w.ethMainnetBalance === undefined || w.usdtEthBalance === undefined) {
        w.ethMainnetBalance = w.ethMainnetBalance === undefined ? 0.05 : w.ethMainnetBalance;
        w.usdtEthBalance = w.usdtEthBalance === undefined ? 1200.0 : w.usdtEthBalance;
        changed = true;
      }
      if (changed) modified = true;
      return w;
    });

    if (modified) {
      localStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(polyfilled));
    }
    return polyfilled;
  } catch (e) {
    console.error("Error parsing stored wallets, resetting", e);
    localStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(DEFAULT_WALLETS));
    return DEFAULT_WALLETS;
  }
};

export const saveWallets = (wallets: MockWallet[]) => {
  localStorage.setItem(STORAGE_KEYS.WALLETS, JSON.stringify(wallets));
};

export const getStoredTransactions = (): MockTransaction[] => {
  const stored = localStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
  if (!stored) {
    const initialTxs: MockTransaction[] = [
      {
        hash: '8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a',
        from: 'TYsN6W2P4k9d6M8z1A2B3C4D5E6F7G8H9I',
        to: 'TBx3b4c5d6e7f8g9h0i1j2k3l4m5n6o7p8',
        amount: 250.0,
        token: 'USDT',
        chain: 'TRON',
        timestamp: Date.now() - 3600000 * 2, // 2 hours ago
        status: 'SUCCESS',
        fee: 5.2,
      },
      {
        hash: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b',
        from: '5K2L3M4N8SolW6P4k9d6M8z1A2B3C4D5E6F7G8H9I0J',
        to: '8SolW6P4k9d6M8z1A2B3C4D5E6F7G8H9I0J1K2L3M4N',
        amount: 15.0,
        token: 'SOL',
        chain: 'SOLANA',
        timestamp: Date.now() - 3600000 * 5, // 5 hours ago
        status: 'SUCCESS',
        fee: 0.00005,
      },
      {
        hash: '9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d',
        from: '0x3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d',
        to: '0x7e8f9a0b1c2d3c4d5e6f7a8b9c0d1e2f3a4b5c6d',
        amount: 500.0,
        token: 'USDT',
        chain: 'BASE',
        timestamp: Date.now() - 3600000 * 24, // 1 day ago
        status: 'SUCCESS',
        fee: 0.00015,
      }
    ];
    localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(initialTxs));
    return initialTxs;
  }
  return JSON.parse(stored);
};

export const saveTransactions = (txs: MockTransaction[]) => {
  localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(txs));
};

// Retrieve or create the user's mock Privy session
export const getActiveUserWallet = (): MockWallet | null => {
  const storedUser = localStorage.getItem(STORAGE_KEYS.LOGGED_IN_USER);
  if (!storedUser) return null;
  
  const user = JSON.parse(storedUser);
  const wallets = getStoredWallets();
  const wallet = wallets.find(w => w.email === user.email || w.googleUser === user.googleUser);
  return wallet || null;
};

// Simulate Privy Login
export const loginMockUser = (email?: string, googleUser?: string): MockWallet => {
  const wallets = getStoredWallets();
  let existing = wallets.find(w => (email && w.email === email) || (googleUser && w.googleUser === googleUser));
  
  if (!existing) {
    // Generate a brand new multi-chain wallet for this new user
    const newWallet: MockWallet = {
      address: generateTronAddress(),
      privateKey: generatePrivateKey(),
      trxBalance: 15.0, // starter TRX
      usdtBalance: 0.0,
      
      solAddress: generateSolanaAddress(),
      solPrivateKey: generatePrivateKey(),
      solBalance: 0.2, // starter SOL
      usdtSolBalance: 0.0,
      
      baseAddress: generateBaseAddress(),
      basePrivateKey: generatePrivateKey(),
      ethBalance: 0.015, // starter ETH
      usdtBaseBalance: 0.0,
      
      ethMainnetBalance: 0.005, // starter Mainnet ETH
      usdtEthBalance: 0.0,
      
      email,
      googleUser,
    };
    wallets.push(newWallet);
    saveWallets(wallets);
    existing = newWallet;
  } else {
    // Upgrade existing wallets that don't have Solana or Base addresses yet
    let needsSave = false;
    if (!existing.solAddress) {
      existing.solAddress = generateSolanaAddress();
      existing.solPrivateKey = generatePrivateKey();
      existing.solBalance = 0.2;
      existing.usdtSolBalance = 0.0;
      needsSave = true;
    }
    if (!existing.baseAddress) {
      existing.baseAddress = generateBaseAddress();
      existing.basePrivateKey = generatePrivateKey();
      existing.ethBalance = 0.015;
      existing.usdtBaseBalance = 0.0;
      needsSave = true;
    }
    if (needsSave) {
      const idx = wallets.findIndex(w => w.address === existing!.address);
      if (idx !== -1) wallets[idx] = existing;
      saveWallets(wallets);
    }
  }
  
  localStorage.setItem(STORAGE_KEYS.LOGGED_IN_USER, JSON.stringify({ email, googleUser }));
  return existing as MockWallet;
};

// Simulate Privy Logout
export const logoutMockUser = () => {
  localStorage.removeItem(STORAGE_KEYS.LOGGED_IN_USER);
};

// Address Validators
export const isValidTronAddress = (address: string): boolean => {
  return /^T[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{33}$/.test(address);
};

export const isValidSolanaAddress = (address: string): boolean => {
  return /^[123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz]{32,44}$/.test(address);
};

export const isValidBaseAddress = (address: string): boolean => {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
};

// Execute simulated transfer
export interface TransferResult {
  success: boolean;
  error?: string;
  tx?: MockTransaction;
}

export const executeMockTransfer = (
  fromAddress: string,
  toAddress: string,
  amount: number,
  token: 'USDT' | 'TRX' | 'SOL' | 'ETH',
  chain: 'TRON' | 'SOLANA' | 'BASE' | 'ETHEREUM'
): TransferResult => {
  // Validate destination address format depending on chain
  if (chain === 'TRON') {
    if (!isValidTronAddress(toAddress)) {
      return { success: false, error: 'Endereço TRON inválido. Deve começar com "T" e ter 34 caracteres.' };
    }
  } else if (chain === 'SOLANA') {
    if (!isValidSolanaAddress(toAddress)) {
      return { success: false, error: 'Endereço Solana inválido. Deve ser Base58 de 32 a 44 caracteres.' };
    }
  } else if (chain === 'BASE' || chain === 'ETHEREUM') {
    if (!isValidBaseAddress(toAddress)) {
      return { success: false, error: 'Endereço Base/Ethereum/EVM inválido. Deve começar com "0x" e ter 42 caracteres hex.' };
    }
  }

  const wallets = getStoredWallets();
  const senderIndex = wallets.findIndex(w => 
    w.address === fromAddress || 
    w.solAddress === fromAddress || 
    w.baseAddress === fromAddress
  );

  if (senderIndex === -1) {
    return { success: false, error: 'Carteira de origem não encontrada.' };
  }

  const sender = wallets[senderIndex];
  
  // Calculate standard network fees
  let fee = 0;
  if (chain === 'TRON') {
    fee = token === 'USDT' ? 5.2 : 0.1;
    if (sender.trxBalance < fee && token === 'USDT') return { success: false, error: `TRX insuficiente para taxas de energia (${fee} TRX necessários).` };
    if (token === 'TRX' && sender.trxBalance < amount + fee) return { success: false, error: `Saldo de TRX insuficiente para envio e taxa (${amount + fee} TRX total).` };
    if (token === 'USDT' && sender.usdtBalance < amount) return { success: false, error: `Saldo de USDT insuficiente (${sender.usdtBalance} USDT disponíveis).` };
  } else if (chain === 'SOLANA') {
    fee = 0.00005;
    if (sender.solBalance < fee && token === 'USDT') return { success: false, error: `SOL insuficiente para taxas de rede (${fee} SOL necessários).` };
    if (token === 'SOL' && sender.solBalance < amount + fee) return { success: false, error: `Saldo de SOL insuficiente para envio e taxa (${amount + fee} SOL total).` };
    if (token === 'USDT' && sender.usdtSolBalance < amount) return { success: false, error: `Saldo de USDT insuficiente na Solana (${sender.usdtSolBalance} USDT disponíveis).` };
  } else if (chain === 'BASE') {
    fee = 0.00015;
    if (sender.ethBalance < fee && token === 'USDT') return { success: false, error: `ETH insuficiente para taxas de rede (${fee} ETH necessários).` };
    if (token === 'ETH' && sender.ethBalance < amount + fee) return { success: false, error: `Saldo de ETH insuficiente para envio e taxa (${amount + fee} ETH total).` };
    if (token === 'USDT' && sender.usdtBaseBalance < amount) return { success: false, error: `Saldo de USDT insuficiente na Base (${sender.usdtBaseBalance} USDT disponíveis).` };
  } else if (chain === 'ETHEREUM') {
    fee = 0.0015;
    if (sender.ethMainnetBalance < fee && token === 'USDT') return { success: false, error: `ETH insuficiente para taxas de rede (${fee} ETH necessários).` };
    if (token === 'ETH' && sender.ethMainnetBalance < amount + fee) return { success: false, error: `Saldo de ETH insuficiente para envio e taxa (${amount + fee} ETH total).` };
    if (token === 'USDT' && sender.usdtEthBalance < amount) return { success: false, error: `Saldo de USDT insuficiente no Ethereum (${sender.usdtEthBalance} USDT disponíveis).` };
  }

  // Find or create recipient
  let recipientIndex = wallets.findIndex(w => 
    w.address === toAddress || 
    w.solAddress === toAddress || 
    w.baseAddress === toAddress
  );

  if (recipientIndex === -1) {
    const newRecipient: MockWallet = {
      address: chain === 'TRON' ? toAddress : generateTronAddress(),
      privateKey: generatePrivateKey(),
      trxBalance: 0,
      usdtBalance: 0,
      
      solAddress: chain === 'SOLANA' ? toAddress : generateSolanaAddress(),
      solPrivateKey: generatePrivateKey(),
      solBalance: 0,
      usdtSolBalance: 0,
      
      baseAddress: (chain === 'BASE' || chain === 'ETHEREUM') ? toAddress : generateBaseAddress(),
      basePrivateKey: generatePrivateKey(),
      ethBalance: 0,
      usdtBaseBalance: 0,
      ethMainnetBalance: 0,
      usdtEthBalance: 0,
    };
    wallets.push(newRecipient);
    saveWallets(wallets);
    recipientIndex = wallets.length - 1;
  }

  // Perform transfer balances updates
  if (chain === 'TRON') {
    if (token === 'TRX') {
      wallets[senderIndex].trxBalance -= (amount + fee);
      wallets[recipientIndex].trxBalance += amount;
    } else {
      wallets[senderIndex].trxBalance -= fee;
      wallets[senderIndex].usdtBalance -= amount;
      wallets[recipientIndex].usdtBalance += amount;
    }
  } else if (chain === 'SOLANA') {
    if (token === 'SOL') {
      wallets[senderIndex].solBalance -= (amount + fee);
      wallets[recipientIndex].solBalance += amount;
    } else {
      wallets[senderIndex].solBalance -= fee;
      wallets[senderIndex].usdtSolBalance -= amount;
      wallets[recipientIndex].usdtSolBalance += amount;
    }
  } else if (chain === 'BASE') {
    if (token === 'ETH') {
      wallets[senderIndex].ethBalance -= (amount + fee);
      wallets[recipientIndex].ethBalance += amount;
    } else {
      wallets[senderIndex].ethBalance -= fee;
      wallets[senderIndex].usdtBaseBalance -= amount;
      wallets[recipientIndex].usdtBaseBalance += amount;
    }
  } else if (chain === 'ETHEREUM') {
    if (token === 'ETH') {
      wallets[senderIndex].ethMainnetBalance -= (amount + fee);
      wallets[recipientIndex].ethMainnetBalance += amount;
    } else {
      wallets[senderIndex].ethMainnetBalance -= fee;
      wallets[senderIndex].usdtEthBalance -= amount;
      wallets[recipientIndex].usdtEthBalance += amount;
    }
  }

  saveWallets(wallets);

  // Generate transaction hash (64 hex characters)
  const hash = generatePrivateKey(); 

  const newTx: MockTransaction = {
    hash,
    from: chain === 'TRON' ? sender.address : chain === 'SOLANA' ? sender.solAddress : sender.baseAddress,
    to: toAddress,
    amount,
    token,
    chain,
    timestamp: Date.now(),
    status: 'SUCCESS',
    fee,
  };

  const txs = getStoredTransactions();
  txs.unshift(newTx); // Add to beginning
  saveTransactions(txs);

  return { success: true, tx: newTx };
};

// Simulate Faucet claim
export const claimMockFaucet = (address: string): { success: boolean; trx: number; usdt: number; sol: number; eth: number } => {
  const wallets = getStoredWallets();
  const idx = wallets.findIndex(w => 
    w.address === address || 
    w.solAddress === address || 
    w.baseAddress === address
  );
  
  if (idx === -1) {
    return { success: false, trx: 0, usdt: 0, sol: 0, eth: 0 };
  }

  const claimTRX = 50;
  const claimUSDT = 1000;
  const claimSOL = 0.5;
  const claimETH = 0.05;

  wallets[idx].trxBalance += claimTRX;
  wallets[idx].usdtBalance += claimUSDT;
  
  wallets[idx].solBalance += claimSOL;
  wallets[idx].usdtSolBalance += claimUSDT;
  
  wallets[idx].ethBalance += claimETH;
  wallets[idx].usdtBaseBalance += claimUSDT;
  
  saveWallets(wallets);

  const activeWallet = wallets[idx];

  // Add faucet txs for all 3 chains
  const newTxs: MockTransaction[] = [
    {
      hash: generatePrivateKey(),
      from: 'SYSTEM_FAUCET_TRON_NILE',
      to: activeWallet.address,
      amount: claimUSDT,
      token: 'USDT',
      chain: 'TRON',
      timestamp: Date.now(),
      status: 'SUCCESS',
      fee: 0,
    },
    {
      hash: generatePrivateKey(),
      from: 'SYSTEM_FAUCET_SOLANA_DEVNET',
      to: activeWallet.solAddress,
      amount: claimUSDT,
      token: 'USDT',
      chain: 'SOLANA',
      timestamp: Date.now(),
      status: 'SUCCESS',
      fee: 0,
    },
    {
      hash: generatePrivateKey(),
      from: 'SYSTEM_FAUCET_BASE_SEPOLIA',
      to: activeWallet.baseAddress,
      amount: claimUSDT,
      token: 'USDT',
      chain: 'BASE',
      timestamp: Date.now(),
      status: 'SUCCESS',
      fee: 0,
    }
  ];
  
  const txs = getStoredTransactions();
  txs.unshift(...newTxs);
  saveTransactions(txs);

  return { success: true, trx: claimTRX, usdt: claimUSDT, sol: claimSOL, eth: claimETH };
};

// Execute simulated Swap locally for Sandbox mode
export const executeMockSwap = (
  address: string,
  chain: 'TRON' | 'SOLANA' | 'BASE',
  fromToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
  toToken: 'USDT' | 'TRX' | 'SOL' | 'ETH',
  fromAmount: number,
  toAmount: number
): { success: boolean; error?: string; tx?: MockTransaction } => {
  const wallets = getStoredWallets();
  const idx = wallets.findIndex(w => w.address === address || w.solAddress === address || w.baseAddress === address);

  if (idx === -1) {
    return { success: false, error: 'Carteira de simulação não encontrada.' };
  }

  const wallet = wallets[idx];

  // Deduct fromToken and add toToken balances
  if (chain === 'TRON') {
    if (fromToken === 'USDT') {
      if (wallet.usdtBalance < fromAmount) return { success: false, error: 'Saldo de USDT insuficiente.' };
      wallet.usdtBalance -= fromAmount;
    } else {
      if (wallet.trxBalance < fromAmount) return { success: false, error: 'Saldo de TRX insuficiente.' };
      wallet.trxBalance -= fromAmount;
    }

    if (toToken === 'USDT') {
      wallet.usdtBalance += toAmount;
    } else {
      wallet.trxBalance += toAmount;
    }
  } else if (chain === 'SOLANA') {
    if (fromToken === 'USDT') {
      if ((wallet.usdtSolBalance || 0) < fromAmount) return { success: false, error: 'Saldo de USDT insuficiente.' };
      wallet.usdtSolBalance = (wallet.usdtSolBalance || 0) - fromAmount;
    } else {
      if (wallet.solBalance < fromAmount) return { success: false, error: 'Saldo de SOL insuficiente.' };
      wallet.solBalance -= fromAmount;
    }

    if (toToken === 'USDT') {
      wallet.usdtSolBalance = (wallet.usdtSolBalance || 0) + toAmount;
    } else {
      wallet.solBalance += toAmount;
    }
  } else {
    // BASE EVM
    if (fromToken === 'USDT') {
      if ((wallet.usdtBaseBalance || 0) < fromAmount) return { success: false, error: 'Saldo de USDT insuficiente.' };
      wallet.usdtBaseBalance = (wallet.usdtBaseBalance || 0) - fromAmount;
    } else {
      if (wallet.ethBalance < fromAmount) return { success: false, error: 'Saldo de ETH insuficiente.' };
      wallet.ethBalance -= fromAmount;
    }

    if (toToken === 'USDT') {
      wallet.usdtBaseBalance = (wallet.usdtBaseBalance || 0) + toAmount;
    } else {
      wallet.ethBalance += toAmount;
    }
  }

  saveWallets(wallets);

  // Create mock swap tx
  const hash = generatePrivateKey();
  const mockTx: MockTransaction = {
    hash,
    from: chain === 'TRON' ? wallet.address : chain === 'SOLANA' ? wallet.solAddress : wallet.baseAddress,
    to: `SWAP_ROUTER_${chain}`,
    amount: fromAmount,
    token: fromToken,
    chain,
    timestamp: Date.now(),
    status: 'SUCCESS',
    fee: chain === 'TRON' ? 0.2 : chain === 'SOLANA' ? 0.00005 : 0.0001,
    description: `Permutou ${fromAmount} ${fromToken} por ${toAmount.toFixed(4)} ${toToken}`
  };

  const txs = getStoredTransactions();
  txs.unshift(mockTx);
  saveTransactions(txs);

  return { success: true, tx: mockTx };
};
