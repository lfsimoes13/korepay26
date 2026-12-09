import type { Transaction } from '../types';

export type InsightPeriodDays = 7 | 30 | 90 | 365;
export type InsightCategoryName = 'Compras' | 'Alimentação' | 'Transporte' | 'Outros';

export interface HomeFinancialOverview {
  totalSpentUsd: number;
  prevSpentUsd: number;
  deltaPct: number | null;
  bars: number[];
}

export interface PeriodCategoryShare {
  name: InsightCategoryName;
  amountUsd: number;
  pct: number;
  color: string;
}

export interface InsightMerchantTx {
  id: string;
  timestamp: number;
  description: string;
  amountUsd: number;
  cardLast4?: string;
}

export interface InsightMerchantSummary {
  key: string;
  displayName: string;
  sampleDescription: string;
  category: InsightCategoryName;
  totalUsd: number;
  pctOfTotal: number;
  count: number;
  transactions: InsightMerchantTx[];
}

export interface InsightSeriesBucket {
  dateLabel: string;
  cumulativeUsd: number;
  bucketSpendUsd: number;
  topMerchants: Array<{
    key: string;
    displayName: string;
    sampleDescription: string;
    amountUsd: number;
  }>;
}

export interface PeriodInsightsData {
  days: InsightPeriodDays;
  totalSpentUsd: number;
  totalInUsd: number;
  dailyAvgUsd: number;
  txCount: number;
  series: number[];
  seriesBuckets: InsightSeriesBucket[];
  xLabels: string[];
  categories: PeriodCategoryShare[];
  merchants: InsightMerchantSummary[];
}

export function isValidInsightTx(tx: Transaction): boolean {
  if (!tx) return false;
  if (tx.kind === 'card_declined' || tx.status === 'DECLINED') return false;
  if (tx.impact === 0) return false;
  return true;
}

export function getTxUsdAmount(tx: Transaction): number {
  if (typeof tx.displayAmount === 'number' && tx.displayAmount > 0) {
    return tx.displayAmount;
  }
  return Math.abs(Number(tx.impact) || 0);
}

export function isInflowTx(tx: Transaction): boolean {
  return tx.impact > 0 || tx.kind === 'deposit' || tx.kind === 'card_refund';
}

const KNOWN_MERCHANT_GROUPS: Array<{ pattern: RegExp; key: string; name: string }> = [
  { pattern: /wal-?mart/i, key: 'walmart', name: 'Wal-Mart' },
  { pattern: /best\s*buy|bestbuy/i, key: 'bestbuy', name: 'Best Buy' },
  { pattern: /\bross\s*(store|dress)?/i, key: 'ross', name: 'Ross' },
  { pattern: /victoria'?s?\s*secret/i, key: 'victoriassecret', name: "Victoria's Secret" },
  { pattern: /box\s*lunch|boxlunch/i, key: 'boxlunch', name: 'BoxLunch' },
  { pattern: /grabscango/i, key: 'grabscango', name: 'GrabsCanGo Markets' },
  { pattern: /\bnike/i, key: 'nike', name: 'Nike' },
  { pattern: /\badidas/i, key: 'adidas', name: 'Adidas' },
  { pattern: /\bvans\b|\bvans\s/i, key: 'vans', name: 'Vans' },
  { pattern: /\blacoste/i, key: 'lacoste', name: 'Lacoste' },
  { pattern: /\bhurley/i, key: 'hurley', name: 'Hurley' },
  { pattern: /\btarget\b/i, key: 'target', name: 'Target' },
  { pattern: /\bpublix\b/i, key: 'publix', name: 'Publix' },
  { pattern: /\bcvs\b/i, key: 'cvs', name: 'CVS Pharmacy' },
  { pattern: /walgreens/i, key: 'walgreens', name: 'Walgreens' },
  { pattern: /\bstarbucks\b/i, key: 'starbucks', name: 'Starbucks' },
  { pattern: /haagen-?dazs/i, key: 'haagendazs', name: 'Häagen-Dazs' },
  { pattern: /\bihop\b/i, key: 'ihop', name: 'IHOP' },
  { pattern: /five\s*guys/i, key: 'fiveguys', name: 'Five Guys' },
  { pattern: /mcdonald/i, key: 'mcdonalds', name: "McDonald's" },
  { pattern: /\buber\b/i, key: 'uber', name: 'Uber' },
  { pattern: /\bapple\b|itunes/i, key: 'apple', name: 'Apple' },
  { pattern: /\bamazon\b|\bamzn\b/i, key: 'amazon', name: 'Amazon' },
  { pattern: /el\s*corte\s*ingles/i, key: 'elcorteingles', name: 'El Corte Inglés' },
  { pattern: /galeries\s*lafayette/i, key: 'galerieslafayette', name: 'Galeries Lafayette' },
  { pattern: /\bprimark\b/i, key: 'primark', name: 'Primark' },
  { pattern: /\bzara\b/i, key: 'zara', name: 'Zara' },
  { pattern: /louis\s*vuitton/i, key: 'louisvuitton', name: 'Louis Vuitton' },
  { pattern: /\bdisney\b/i, key: 'disney', name: 'Disney' },
  { pattern: /universal/i, key: 'universal', name: 'Universal' },
];

export function normalizeMerchantGroup(description: string): {
  key: string;
  displayName: string;
  sampleDescription: string;
} {
  const raw = String(description || 'Estabelecimento').trim() || 'Estabelecimento';
  for (const g of KNOWN_MERCHANT_GROUPS) {
    if (g.pattern.test(raw)) {
      return { key: g.key, displayName: g.name, sampleDescription: raw };
    }
  }

  let cleaned = raw
    .replace(/^(sq|tst)\s*\*/i, '')
    .replace(/#\s*\d+.*$/i, '')
    .replace(/\b\d{4,}\b/g, '')
    .replace(/\b(orlando|miami|nyc|us|usa|inc|llc|store|shop)\b\.?/gi, ' ')
    .replace(/[*_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) cleaned = raw;
  const titled = cleaned
    .toLowerCase()
    .replace(/(?:^|\s)\S/g, (c) => c.toUpperCase())
    .slice(0, 32);

  return {
    key: cleaned.toLowerCase(),
    displayName: titled,
    sampleDescription: raw,
  };
}

export function classifySpendCategory(tx: Transaction): InsightCategoryName {
  const cat = String(tx.merchantCategory || '').toLowerCase();
  const desc = String(tx.description || '').toLowerCase();
  const combined = `${cat} ${desc}`;

  if (
    /^tst\*|grill|restaur|food|eat|coffee|cafe|bakery|donut|bagel|gelato|ice\s*cream|starbucks|pret\s*a\s*manger|costa\s*coffee|laduree|amorino|venchi|eataly|mcdonald|burger|wendy|taco|chick|popeyes|kfc|subway|chipotle|five\s*guys|shake\s*shack|in-?n-?out|panda\s*express|panera|ihop|denny|waffle|olive\s*garden|cheesecake|red\s*lobster|longhorn|texas\s*roadhouse|applebee|chili|tgi\s*friday|hooters|buffalo|raising|outback|domino|pizza|papa\s*john|dunkin|krispy|haagen|baskin|ben\s*&\s*jerry|dairy\s*queen|cold\s*stone|jamba|nespresso|market|grocery|superm|publix|whole\s*foods|trader\s*joe|aldi|lidl|mercadona|pingo\s*doce|continente|monoprix|franprix|esselunga|conad|auchan|rewe|edeka|kroger|safeway|7-?eleven|wawa|circle\s*k|grabscango|doordash|grubhub|instacart|glovo|deliveroo|just\s*eat|ifood|rappi|bocas/i.test(
      combined
    )
  ) {
    return 'Alimentação';
  }

  if (
    /\buber\b|\blyft\b|\bwaymo\b|\bbolt\b|\bcabify\b|free\s*now|\b99\b|\btaxi\b|\bcab\b|transport|transit|airline|flight|airport|american\s*air|delta\s*air|united\s*air|southwest|jetblue|spirit\s*air|frontier\s*air|tap\s*air|flytap|\biberia\b|air\s*france|\bklm\b|lufthansa|british\s*airways|ita\s*airways|ryanair|easyjet|vueling|transavia|wizz\s*air|\blatam\b|\bvoegol\b|\bvoeazul\b|\bhertz\b|\bavis\b|enterprise\s*rent|budget\s*rent|alamo\s*rent|\bsixt\b|europcar|\bturo\b|brightline|\bamtrak\b|eurostar|\bsncf\b|ouigo|trenitalia|\brenfe\b|deutsche\s*bahn|flixbus|\btfl\b|\bratp\b|\bmta\b|navigo|oyster|sunpass|\bchevron\b|\bexxon\b|\bmobil\b|\bshell\b|\bbp\b|\bsunoco\b|\bvalero\b|\btexaco\b|totalenergies|\brepsol\b|\bgalp\b|\bgas\b|\bfuel\b|\bpark\b|garage|valet|\btoll\b/i.test(
      combined
    )
  ) {
    return 'Transporte';
  }

  if (
    /saque|envio korepay|transferência|withdraw|p2p|netflix|spotify|youtube|google|openai|chatgpt|claude|microsoft|adobe|vercel|github|cursor|t-?mobile|verizon|att\b|usps|fedex|dhl|cvs|walgreens|rite\s*aid|pharm/i.test(
      combined
    )
  ) {
    return 'Outros';
  }

  if (
    tx.kind === 'card_expense' ||
    tx.kind === 'card_settled' ||
    /best\s*buy|wal-?mart|target|costco|ross|marshalls|tj\s*maxx|burlington|home\s*depot|lowe|dollar|five\s*below|kohl|macy|nordstrom|bloomingdale|saks|neiman|dillard|jcpenney|ikea|box\s*lunch|hot\s*topic|gamestop|lego|victoria|bath|nike|adidas|vans|lacoste|hurley|under\s*armour|new\s*balance|puma|reebok|converse|foot\s*locker|lululemon|tommy|calvin|ralph|michael\s*kors|coach|kate\s*spade|tory|gap\b|old\s*navy|abercrombie|hollister|american\s*eagle|forever\s*21|h\s*&\s*m|uniqlo|levi|crocs|oakley|sunglass|ray-?ban|pandora|swarovski|ulta|sephora|zara|shein|shopee|amazon|mercadoliv|apple|store|shop|mall|retail/i.test(
      combined
    )
  ) {
    return 'Compras';
  }

  return 'Outros';
}

export function computeHomeFinancialOverview(transactions: Transaction[], nowMs = Date.now()): HomeFinancialOverview {
  const d = new Date(nowMs);
  const curMonthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const prevMonthStart = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const barSlots = 10;
  const bars = new Array<number>(barSlots).fill(0);
  const monthSpan = Math.max(1, nowMs - curMonthStart);

  let totalSpentUsd = 0;
  let prevSpentUsd = 0;

  for (const tx of transactions || []) {
    if (!isValidInsightTx(tx) || isInflowTx(tx)) continue;
    const amt = getTxUsdAmount(tx);
    if (amt <= 0) continue;

    if (tx.timestamp >= curMonthStart && tx.timestamp <= nowMs) {
      totalSpentUsd += amt;
      const idx = Math.min(
        barSlots - 1,
        Math.max(0, Math.floor(((tx.timestamp - curMonthStart) / monthSpan) * barSlots))
      );
      bars[idx] += amt;
    } else if (tx.timestamp >= prevMonthStart && tx.timestamp < curMonthStart) {
      prevSpentUsd += amt;
    }
  }

  const deltaPct =
    prevSpentUsd > 0.01 ? ((totalSpentUsd - prevSpentUsd) / prevSpentUsd) * 100 : null;

  return {
    totalSpentUsd: Number(totalSpentUsd.toFixed(2)),
    prevSpentUsd: Number(prevSpentUsd.toFixed(2)),
    deltaPct: deltaPct === null ? null : Number(deltaPct.toFixed(1)),
    bars,
  };
}

function formatShortBrDate(ts: number): string {
  const raw = new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
  const clean = raw.replace(/\./g, '').replace(/\s+de\s+/i, ' ');
  return clean.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function computePeriodInsights(
  transactions: Transaction[],
  days: InsightPeriodDays,
  nowMs = Date.now()
): PeriodInsightsData {
  const startMs = nowMs - days * 86_400_000;
  const bucketCount = 12;
  const span = Math.max(1, nowMs - startMs);
  const bucketSpend = new Array<number>(bucketCount).fill(0);
  const bucketMerchants = Array.from(
    { length: bucketCount },
    () => new Map<string, { key: string; displayName: string; sampleDescription: string; amountUsd: number }>()
  );

  let totalSpentUsd = 0;
  let totalInUsd = 0;
  let txCount = 0;

  const categoryTotals: Record<InsightCategoryName, number> = {
    Compras: 0,
    Alimentação: 0,
    Transporte: 0,
    Outros: 0,
  };

  const merchantMap = new Map<
    string,
    {
      key: string;
      displayName: string;
      sampleDescription: string;
      categoryTotals: Record<InsightCategoryName, number>;
      totalUsd: number;
      count: number;
      transactions: InsightMerchantTx[];
    }
  >();

  for (const tx of transactions || []) {
    if (!isValidInsightTx(tx)) continue;
    if (tx.timestamp < startMs || tx.timestamp > nowMs) continue;
    const amt = getTxUsdAmount(tx);
    if (amt <= 0) continue;

    txCount += 1;
    if (isInflowTx(tx)) {
      totalInUsd += amt;
    } else {
      totalSpentUsd += amt;
      const cat = classifySpendCategory(tx);
      categoryTotals[cat] += amt;
      const bIdx = Math.min(
        bucketCount - 1,
        Math.max(0, Math.floor(((tx.timestamp - startMs) / span) * bucketCount))
      );
      bucketSpend[bIdx] += amt;

      const mg = normalizeMerchantGroup(tx.description);
      const bMap = bucketMerchants[bIdx];
      const prevBucketM = bMap.get(mg.key);
      if (prevBucketM) {
        prevBucketM.amountUsd += amt;
      } else {
        bMap.set(mg.key, { ...mg, amountUsd: amt });
      }

      let mEntry = merchantMap.get(mg.key);
      if (!mEntry) {
        mEntry = {
          key: mg.key,
          displayName: mg.displayName,
          sampleDescription: mg.sampleDescription,
          categoryTotals: { Compras: 0, Alimentação: 0, Transporte: 0, Outros: 0 },
          totalUsd: 0,
          count: 0,
          transactions: [],
        };
        merchantMap.set(mg.key, mEntry);
      }
      mEntry.totalUsd += amt;
      mEntry.count += 1;
      mEntry.categoryTotals[cat] += amt;
      mEntry.transactions.push({
        id: tx.id,
        timestamp: tx.timestamp,
        description: tx.description,
        amountUsd: Number(amt.toFixed(2)),
        cardLast4: tx.cardLast4,
      });
    }
  }

  // Cumulative spending progression + detailed scrubber buckets
  const series: number[] = [];
  const seriesBuckets: InsightSeriesBucket[] = [];
  let running = 0;
  for (let i = 0; i < bucketCount; i++) {
    running += bucketSpend[i];
    const cumRounded = Number(running.toFixed(2));
    series.push(cumRounded);
    const bucketTs = startMs + ((i + 0.5) / bucketCount) * span;
    const topMerchants = Array.from(bucketMerchants[i].values())
      .sort((a, b) => b.amountUsd - a.amountUsd)
      .slice(0, 3)
      .map((m) => ({ ...m, amountUsd: Number(m.amountUsd.toFixed(2)) }));
    seriesBuckets.push({
      dateLabel: formatShortBrDate(bucketTs),
      cumulativeUsd: cumRounded,
      bucketSpendUsd: Number(bucketSpend[i].toFixed(2)),
      topMerchants,
    });
  }

  const xLabels = [0, 0.33, 0.66, 1].map((p) => formatShortBrDate(startMs + p * span));

  const palette: Record<InsightCategoryName, string> = {
    Compras: '#E4E4E7',
    Alimentação: '#A1A1AA',
    Transporte: '#71717A',
    Outros: '#3F3F46',
  };

  const orderedCats = (['Compras', 'Alimentação', 'Transporte', 'Outros'] as const)
    .map((name) => ({
      name,
      amountUsd: Number(categoryTotals[name].toFixed(2)),
      pct: totalSpentUsd > 0 ? Math.round((categoryTotals[name] / totalSpentUsd) * 100) : 0,
      color: palette[name],
    }))
    .filter((c) => c.amountUsd > 0 || totalSpentUsd === 0);

  // Ensure percentages sum cleanly to 100% when there is spend
  if (totalSpentUsd > 0 && orderedCats.length > 0) {
    const sumPct = orderedCats.reduce((acc, c) => acc + c.pct, 0);
    if (sumPct !== 100) {
      orderedCats[0].pct = Math.max(0, orderedCats[0].pct + (100 - sumPct));
    }
  }

  const merchants: InsightMerchantSummary[] = Array.from(merchantMap.values())
    .map((m) => {
      let dominantCat: InsightCategoryName = 'Outros';
      let bestAmt = -1;
      for (const c of ['Compras', 'Alimentação', 'Transporte', 'Outros'] as const) {
        if (m.categoryTotals[c] > bestAmt) {
          bestAmt = m.categoryTotals[c];
          dominantCat = c;
        }
      }
      const sortedTxs = [...m.transactions].sort((a, b) => b.timestamp - a.timestamp);
      return {
        key: m.key,
        displayName: m.displayName,
        sampleDescription: m.sampleDescription,
        category: dominantCat,
        totalUsd: Number(m.totalUsd.toFixed(2)),
        pctOfTotal: totalSpentUsd > 0 ? Math.round((m.totalUsd / totalSpentUsd) * 100) : 0,
        count: m.count,
        transactions: sortedTxs,
      };
    })
    .sort((a, b) => b.totalUsd - a.totalUsd);

  return {
    days,
    totalSpentUsd: Number(totalSpentUsd.toFixed(2)),
    totalInUsd: Number(totalInUsd.toFixed(2)),
    dailyAvgUsd: Number((totalSpentUsd / Math.max(1, days)).toFixed(2)),
    txCount,
    series,
    seriesBuckets,
    xLabels,
    categories: orderedCats,
    merchants,
  };
}
