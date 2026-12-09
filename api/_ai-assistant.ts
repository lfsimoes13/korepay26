import type { VercelRequest, VercelResponse } from '@vercel/node';
import Groq from 'groq-sdk';
import { applyCors, requireAuth } from './auth-middleware.js';
import { getAllUsers, getUserBalance, getUserTransactions } from './ledger-service.js';
import { getUserPrefs } from './_user-prefs-service.js';
import { deriveTronDepositAddress } from './tron-service.js';
import { getInviteRegistry, buildDefaultUserCode } from './_invites-service.js';

export const GROQ_MODEL = 'openai/gpt-oss-120b';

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
        actionTab?: 'home' | 'insights' | 'card' | 'account' | 'deposit' | 'withdraw';
        actionLabel?: string;
      }>;
    }
  | {
      type: 'commerce_products';
      title: string;
      subtitle?: string;
      items: Array<{
        name: string;
        price?: string;
        store: string;
        storeDescriptor: string;
        highlight?: string;
        imageUrl?: string | null;
        fallbackImageUrl?: string | null;
        productUrl?: string | null;
      }>;
    }
  | {
      type: 'location_map';
      title: string;
      subtitle?: string;
      locations: Array<{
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
      }>;
    };

interface NormalizedTx {
  id: string;
  timestampMs: number;
  timestampIso: string;
  kind: string;
  status: string;
  impactUsd: number;
  amountUsd: number;
  isInflow: boolean;
  description: string;
  cardLast4: string | null;
  merchantCity: string | null;
  merchantCountry: string | null;
  category: 'Compras' | 'Alimentação' | 'Transporte' | 'Outros';
}

interface CatalogBrand {
  name: string;
  descriptor: string;
  region: 'US' | 'EU' | 'BR' | 'GLOBAL';
  category: string;
  note: string;
  keywords: string;
}

const BRAND_CATALOG: CatalogBrand[] = [
  { name: 'Best Buy', descriptor: 'BEST BUY 0001530', region: 'US', category: 'Eletrônicos', note: 'Eletrônicos, notebooks, Apple e acessórios nos EUA.', keywords: 'eletronicos tecnologia tv iphone notebook orlando miami eua' },
  { name: 'Wal-Mart', descriptor: 'WAL-MART #0908', region: 'US', category: 'Varejo & Mercado', note: 'Supercenter americano para compras do dia a dia e viagem.', keywords: 'mercado supermercado compras barato orlando eua' },
  { name: 'Ross Dress for Less', descriptor: 'ROSS STORE #2241', region: 'US', category: 'Outlet & Moda', note: 'Outlet famoso de roupas, malas e marcas nos EUA.', keywords: 'outlet roupas malas barato orlando miami compras eua' },
  { name: 'Target', descriptor: 'TARGET 0001234', region: 'US', category: 'Varejo & Mercado', note: 'Departamento americano de casa, beleza, mercado e eletrônicos.', keywords: 'varejo mercado casa beleza compras eua' },
  { name: 'Apple Store', descriptor: 'APPLE STORE', region: 'GLOBAL', category: 'Tecnologia', note: 'iPhone, MacBook, iPad e serviços iCloud/App Store.', keywords: 'iphone macbook ipad tecnologia loja apple eua europa' },
  { name: 'Nike', descriptor: 'NikePOS_US', region: 'GLOBAL', category: 'Esportes & Outlet', note: 'Tênis e roupas esportivas — presença forte em outlets.', keywords: 'tenis esportes outlet orlando roupas nike' },
  { name: 'Adidas', descriptor: 'Adidas AMERICA, INC.', region: 'GLOBAL', category: 'Esportes & Outlet', note: 'Calçados e vestuário esportivo global.', keywords: 'tenis esportes outlet roupas adidas' },
  { name: "Victoria's Secret", descriptor: "VICTORIA'S SECRET #1493", region: 'US', category: 'Moda & Beleza', note: 'Perfumes, cremes e moda em shoppings e outlets dos EUA.', keywords: 'perfume beleza shopping outlet orlando miami' },
  { name: 'Lacoste', descriptor: 'LACOSTE #475 ORLANDO PRI', region: 'GLOBAL', category: 'Moda & Outlet', note: 'Moda casual francesa muito procurada em outlets.', keywords: 'roupas polo outlet orlando franca moda' },
  { name: 'Publix', descriptor: 'PUBLIX #0812', region: 'US', category: 'Supermercado', note: 'Rede de supermercados muito popular na Flórida.', keywords: 'mercado supermercado comida florida orlando miami' },
  { name: 'Whole Foods', descriptor: 'WHOLE FOODS MARKET', region: 'US', category: 'Supermercado', note: 'Mercado orgânico e gastronomia premium nos EUA.', keywords: 'mercado organico comida saudavel eua' },
  { name: 'CVS Pharmacy', descriptor: 'CVS/PHARMACY #0412', region: 'US', category: 'Farmácia', note: 'Farmácia, vitaminas e conveniência 24h nos EUA.', keywords: 'farmacia remedio vitaminas conveniencia eua' },
  { name: 'Five Guys', descriptor: 'FIVE GUYS 0312', region: 'US', category: 'Alimentação', note: 'Hambúrgueres artesanais e batatas nos EUA e Europa.', keywords: 'hamburguer burger fast food restaurante comida eua europa' },
  { name: 'IHOP', descriptor: 'IHOP 360093', region: 'US', category: 'Alimentação', note: 'Café da manhã americano clássico e panquecas.', keywords: 'cafe da manha panqueca restaurante comida orlando eua' },
  { name: 'Starbucks', descriptor: 'STARBUCKS', region: 'GLOBAL', category: 'Cafeteria', note: 'Cafés e bebidas geladas em praticamente todo destino.', keywords: 'cafe cafeteria bebidas global eua europa' },
  { name: 'Universal Orlando', descriptor: 'UNIVERSAL ORLANDO RESORT', region: 'US', category: 'Turismo & Parques', note: 'Parques temáticos, ingressos e lojas em Orlando.', keywords: 'parque turismo ingressos orlando viagem' },
  { name: 'Disney', descriptor: 'WALT DISNEY WORLD', region: 'US', category: 'Turismo & Parques', note: 'Parques Disney, resorts e Disney Springs.', keywords: 'parque turismo ingressos orlando paris viagem' },
  { name: 'El Corte Inglés', descriptor: 'EL CORTE INGLES MADRID', region: 'EU', category: 'Departamento & Turismo', note: 'Maior loja de departamentos da Espanha e Portugal (com Tax Free).', keywords: 'espanha madrid barcelona lisboa europa compras tax free departamento' },
  { name: 'Galeries Lafayette', descriptor: 'GALERIES LAFAYETTE PARIS', region: 'EU', category: 'Luxo & Departamento', note: 'Ícone de compras e marcas de luxo em Paris.', keywords: 'paris franca europa luxo compras departamento' },
  { name: 'Louis Vuitton', descriptor: 'LOUIS VUITTON CHAMPS ELYSEES', region: 'EU', category: 'Luxo', note: 'Bolsas, malas e artigos de luxo — forte demanda em Paris e Milão.', keywords: 'luxo bolsas grife paris milao europa' },
  { name: 'Primark', descriptor: 'PRIMARK GRAN VIA', region: 'EU', category: 'Moda Acessível', note: 'Fast fashion com preços super acessíveis na Europa.', keywords: 'barato roupas moda europa madrid londres lisboa' },
  { name: 'Zara', descriptor: 'ZARA', region: 'EU', category: 'Moda', note: 'Moda europeia com excelente custo-benefício na Espanha e Europa.', keywords: 'moda roupas espanha europa shopping' },
  { name: 'Tiffany & Co.', descriptor: 'TIFFANY & CO NYC', region: 'US', category: 'Joalheria & Luxo', note: 'Joalheria icônica em Nova York e principais capitais.', keywords: 'joias luxo nyc nova york presente' },
  { name: 'TAP Air Portugal', descriptor: 'TAP AIR PORTUGAL', region: 'EU', category: 'Companhia Aérea', note: 'Principal porta de entrada Brasil ↔ Europa via Lisboa/Porto.', keywords: 'voo passagem aerea portugal lisboa europa viagem' },
  { name: 'Ryanair', descriptor: 'RYANAIR DUBLIN', region: 'EU', category: 'Companhia Aérea', note: 'Voos low-cost entre capitais europeias.', keywords: 'voo passagem aerea barato europa viagem' },
  { name: 'Eurostar', descriptor: 'EUROSTAR LONDON ST PANCRAS', region: 'EU', category: 'Trem & Mobilidade', note: 'Trem de alta velocidade ligando Londres, Paris, Bruxelas e Amsterdã.', keywords: 'trem londres paris europa transporte viagem' },
  { name: 'Trenitalia', descriptor: 'TRENITALIA ROMA TERMINI', region: 'EU', category: 'Trem & Mobilidade', note: 'Trens de alta velocidade pela Itália (Roma, Milão, Florença, Veneza).', keywords: 'trem italia roma milao transporte viagem europa' },
  { name: 'Airalo', descriptor: 'AIRALO ESIM', region: 'GLOBAL', category: 'eSIM & Viagem', note: 'Internet móvel internacional via eSIM para EUA e Europa.', keywords: 'esim chip internet viagem dados celular internacional' },
  { name: 'GetYourGuide', descriptor: 'GETYOURGUIDE BERLIN', region: 'EU', category: 'Turismo & Passeios', note: 'Ingressos e passeios guiados na Europa e EUA.', keywords: 'passeios ingressos museu turismo viagem europa' },
  { name: 'Pret A Manger', descriptor: 'PRET A MANGER LONDON', region: 'EU', category: 'Alimentação', note: 'Cafés e refeições rápidas muito populares em Londres e Paris.', keywords: 'comida cafe sanduiche londres paris europa' },
  { name: 'Lidl', descriptor: 'LIDL LISBOA', region: 'EU', category: 'Supermercado', note: 'Supermercado econômico presente em toda a Europa.', keywords: 'mercado supermercado barato portugal espanha europa' },
  { name: 'Mercadona', descriptor: 'MERCADONA BARCELONA', region: 'EU', category: 'Supermercado', note: 'Supermercado favorito na Espanha e em Portugal.', keywords: 'mercado supermercado espanha portugal comida europa' },
  { name: 'Uber', descriptor: 'UBER TRIP', region: 'GLOBAL', category: 'Mobilidade', note: 'Transporte por aplicativo nos EUA, Europa e Brasil.', keywords: 'transporte carro corrida mobilidade aeroporto' },
  { name: 'Bolt', descriptor: 'BOLT.EU LISBOA', region: 'EU', category: 'Mobilidade', note: 'Alternativa muito usada ao Uber em Portugal e na Europa.', keywords: 'transporte carro corrida lisboa portugal europa' },
];

const KOREPAY_PRODUCTS = [
  {
    name: 'Cartão Virtual Visa USDT',
    tag: 'Internacional · Apple Pay / Google Pay',
    description: 'Gaste seu saldo USDT diretamente em lojas físicas e online nos EUA, Europa e mundo todo. Emissão gratuita após KYC.',
    fee: 'Emissão grátis · 3,00% por compra · Limite padrão até 2.500 USDT / 30 dias',
    actionTab: 'card' as const,
    actionLabel: 'Abrir Cartões',
    keywords: 'cartao visa virtual fisico apple pay google pay internacional limite taxa compra',
  },
  {
    name: 'Receber & Comprar USDT',
    tag: 'Solana SPL · TRON TRC-20 · PIX',
    description: 'Receba USDT via Solana (SPL), TRON (TRC-20) ou transferência interna P2P KorePay sem taxa de depósito.',
    fee: 'Depósito cripto e P2P grátis',
    actionTab: 'deposit' as const,
    actionLabel: 'Ir para Receber',
    keywords: 'deposito receber comprar usdt pix solana tron trc20 spl saldo',
  },
  {
    name: 'Pagar & Enviar (P2P + Cripto)',
    tag: 'Instantâneo · Global',
    description: 'Envie USDT para outros @usuários KorePay com taxa zero ou saque para carteiras externas Solana/TRON.',
    fee: 'KorePay → KorePay grátis · Saque externo 1,00% (mín. 2,00 SOL / 3,50 TRON)',
    actionTab: 'withdraw' as const,
    actionLabel: 'Ir para Pagar',
    keywords: 'pagar enviar transferir saque p2p taxa solana tron',
  },
  {
    name: 'Insights Financeiros',
    tag: 'Análise em tempo real',
    description: 'Acompanhe evolução de consumo (7d, 30d, 90d, 1 ano), donut interativo por categoria e ranking de estabelecimentos.',
    fee: 'Incluído na conta',
    actionTab: 'insights' as const,
    actionLabel: 'Ver Insights',
    keywords: 'insights relatorio grafico gastos categorias estabelecimentos analise',
  },
  {
    name: 'Programa Convidar Pessoas',
    tag: 'Código exclusivo',
    description: 'Compartilhe seu código alfanumérico exclusivo de 8 caracteres para convidar amigos para a KorePay.',
    fee: 'Meta de 10 indicados',
    actionTab: 'account' as const,
    actionLabel: 'Ver Conta',
    keywords: 'convite indicacao indicar codigo amigos referral',
  },
  {
    name: 'Segurança, Face ID & 2FA',
    tag: 'Proteção da conta',
    description: 'Configure Face ID / Passkey, PIN de 6 dígitos, verificação em 2 etapas por e-mail e limites por transferência.',
    fee: 'Incluído na conta',
    actionTab: 'account' as const,
    actionLabel: 'Configurar Segurança',
    keywords: 'seguranca face id biometria pin 2fa dispositivos senha privacidade',
  },
];

function classifyTxCategory(description: string, kind: string): 'Compras' | 'Alimentação' | 'Transporte' | 'Outros' {
  const s = `${description || ''} ${kind || ''}`.toLowerCase();
  if (
    /^tst\*|grill|restaur|food|eat|coffee|cafe|bakery|donut|bagel|gelato|ice\s*cream|starbucks|pret\s*a\s*manger|costa\s*coffee|laduree|amorino|venchi|eataly|mcdonald|burger|wendy|taco|chick|popeyes|kfc|subway|chipotle|five\s*guys|shake\s*shack|in-?n-?out|panda\s*express|panera|ihop|denny|waffle|olive\s*garden|cheesecake|red\s*lobster|longhorn|texas\s*roadhouse|applebee|chili|tgi\s*friday|hooters|buffalo|raising|outback|domino|pizza|papa\s*john|dunkin|krispy|haagen|baskin|ben\s*&\s*jerry|dairy\s*queen|cold\s*stone|jamba|nespresso|market|grocery|superm|publix|whole\s*foods|trader\s*joe|aldi|lidl|mercadona|pingo\s*doce|continente|monoprix|franprix|esselunga|conad|auchan|rewe|edeka|kroger|safeway|7-?eleven|wawa|circle\s*k|grabscango|doordash|grubhub|instacart|glovo|deliveroo|just\s*eat|ifood|rappi|bocas/i.test(s)
  ) {
    return 'Alimentação';
  }
  if (
    /\buber\b|\blyft\b|\bwaymo\b|\bbolt\b|\bcabify\b|free\s*now|\b99\b|\btaxi\b|\bcab\b|transport|transit|airline|flight|airport|american\s*air|delta\s*air|united\s*air|southwest|jetblue|spirit\s*air|frontier\s*air|tap\s*air|flytap|\biberia\b|air\s*france|\bklm\b|lufthansa|british\s*airways|ita\s*airways|ryanair|easyjet|vueling|transavia|wizz\s*air|\blatam\b|\bvoegol\b|\bvoeazul\b|\bhertz\b|\bavis\b|enterprise\s*rent|budget\s*rent|alamo\s*rent|\bsixt\b|europcar|\bturo\b|brightline|\bamtrak\b|eurostar|\bsncf\b|ouigo|trenitalia|\brenfe\b|deutsche\s*bahn|flixbus|\btfl\b|\bratp\b|\bmta\b|navigo|oyster|sunpass|\bchevron\b|\bexxon\b|\bmobil\b|\bshell\b|\bbp\b|\bsunoco\b|\bvalero\b|\btexaco\b|totalenergies|\brepsol\b|\bgalp\b|\bgas\b|\bfuel\b|\bpark\b|garage|valet|\btoll\b/i.test(s)
  ) {
    return 'Transporte';
  }
  if (/saque|envio korepay|transferência|withdraw|p2p|netflix|spotify|youtube|google|openai|chatgpt|claude|microsoft|adobe|vercel|github|cursor|t-?mobile|verizon|att\b|usps|fedex|dhl|cvs|walgreens|rite\s*aid|pharm/i.test(s)) {
    return 'Outros';
  }
  if (kind === 'card_expense' || kind === 'card_settled') return 'Compras';
  return 'Outros';
}

function normalizeMerchantLabel(description: string): { key: string; name: string } {
  const raw = String(description || 'Estabelecimento').trim() || 'Estabelecimento';
  const known: Array<[RegExp, string, string]> = [
    [/wal-?mart/i, 'walmart', 'Wal-Mart'],
    [/best\s*buy|bestbuy/i, 'bestbuy', 'Best Buy'],
    [/\bross\s*(store|dress)?/i, 'ross', 'Ross'],
    [/victoria'?s?\s*secret/i, 'victoriassecret', "Victoria's Secret"],
    [/box\s*lunch|boxlunch/i, 'boxlunch', 'BoxLunch'],
    [/grabscango/i, 'grabscango', 'GrabsCanGo Markets'],
    [/\bnike/i, 'nike', 'Nike'],
    [/\badidas/i, 'adidas', 'Adidas'],
    [/\bvans\b|\bvans\s/i, 'vans', 'Vans'],
    [/\blacoste/i, 'lacoste', 'Lacoste'],
    [/\bhurley/i, 'hurley', 'Hurley'],
    [/\btarget\b/i, 'target', 'Target'],
    [/\bpublix\b/i, 'publix', 'Publix'],
    [/\bstarbucks\b/i, 'starbucks', 'Starbucks'],
    [/\bihop\b/i, 'ihop', 'IHOP'],
    [/five\s*guys/i, 'fiveguys', 'Five Guys'],
    [/\buber\b/i, 'uber', 'Uber'],
  ];
  for (const [re, key, name] of known) {
    if (re.test(raw)) return { key, name };
  }
  const cleaned = raw
    .replace(/^(sq|tst)\s*\*/i, '')
    .replace(/#\s*\d+.*$/i, '')
    .replace(/\b\d{4,}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || raw;
  return {
    key: base.toLowerCase(),
    name: base.toLowerCase().replace(/(?:^|\s)\S/g, (c) => c.toUpperCase()).slice(0, 32),
  };
}

export function isAssistantAllowedUsername(username?: string | null): boolean {
  const clean = String(username || '').trim().replace(/^@/, '').trim().toLowerCase();
  return clean === 'lucas';
}

export function stripGroqCitations(text: string): string {
  return String(text || '')
    .replace(/【[^】]*】/g, '')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

const BRAND_NAME_STOPWORDS = new Set([
  'for', 'the', 'and', 'air', 'less', 'dress', 'store', 'stores', 'market', 'resort',
  'orlando', 'miami', 'florida', 'nyc', 'york', 'paris', 'london', 'londres',
  'madrid', 'barcelona', 'lisboa', 'portugal', 'espanha', 'franca', 'italia',
  'roma', 'milao', 'berlin', 'dublin', 'europa', 'eua', 'usa', 'brasil',
]);

const BRAND_QUERY_STOPWORDS = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'de', 'da', 'do', 'das', 'dos',
  'em', 'na', 'no', 'nas', 'nos', 'por', 'para', 'pra', 'com', 'sem',
  'que', 'qual', 'quais', 'onde', 'como', 'tem', 'fica', 'ficam',
  'loja', 'lojas', 'marca', 'marcas', 'unidade', 'unidades', 'endereco',
  'enderecos', 'shopping', 'shoppings', 'perto', 'sobre', 'mostre', 'mostrar',
]);

function normalizeSearchText(value: string): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterBrandsCatalog(query?: string, regionRaw?: string): CatalogBrand[] {
  const region = String(regionRaw || 'ALL').toUpperCase();
  const regionPool = BRAND_CATALOG.filter(
    (b) => region === 'ALL' || b.region === region || b.region === 'GLOBAL'
  );

  const normQuery = normalizeSearchText(query || '');
  if (!normQuery) return regionPool.slice(0, 8);

  const rawTokens = normQuery.split(' ').filter((t) => t.length >= 2);
  const tokens = rawTokens.filter((t) => !BRAND_QUERY_STOPWORDS.has(t));
  if (tokens.length === 0) return regionPool.slice(0, 8);

  // 1) Check if the user explicitly named one or more brands (e.g. "lojas da Ross em Orlando" -> only Ross)
  const directBrandMatches: Array<{ brand: CatalogBrand; score: number }> = [];
  for (const b of regionPool) {
    const brandNameNorm = normalizeSearchText(b.name);
    const brandCompact = brandNameNorm.replace(/\s+/g, '');
    const brandWords = brandNameNorm
      .split(' ')
      .filter((w) => w.length >= 3 && !BRAND_NAME_STOPWORDS.has(w));

    let nameScore = 0;
    if (normQuery.includes(brandNameNorm)) {
      nameScore += 10;
    }
    for (const tok of tokens) {
      if (tok.length < 3) continue;
      if (brandCompact === tok) {
        nameScore += 8;
      } else if (brandWords.some((bw) => bw === tok || (tok.length >= 4 && bw.startsWith(tok)))) {
        nameScore += 6;
      }
    }
    if (nameScore > 0) {
      directBrandMatches.push({ brand: b, score: nameScore });
    }
  }

  if (directBrandMatches.length > 0) {
    return directBrandMatches
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((entry) => entry.brand);
  }

  // 2) Category / city / region discovery query (e.g. "outlets em orlando", "mercados na europa")
  const scored: Array<{ brand: CatalogBrand; matchedCount: number; score: number }> = [];
  for (const b of regionPool) {
    const hay = normalizeSearchText(`${b.name} ${b.category} ${b.note} ${b.keywords} ${b.region}`);
    const hayWords = hay.split(' ');
    let matchedCount = 0;
    let score = 0;
    for (const tok of tokens) {
      const stem = tok.endsWith('s') && tok.length >= 5 ? tok.slice(0, -1) : tok;
      if (hayWords.some((hw) => hw === tok || hw === stem || (stem.length >= 4 && hw.startsWith(stem)))) {
        matchedCount += 1;
        score += normalizeSearchText(b.category).includes(stem) ? 3 : 2;
      } else if (stem.length >= 4 && hay.includes(stem)) {
        matchedCount += 1;
        score += 1;
      }
    }
    if (matchedCount > 0) {
      scored.push({ brand: b, matchedCount, score });
    }
  }

  const allTokensMatched = scored.filter((s) => s.matchedCount === tokens.length);
  const bestPool = allTokensMatched.length > 0 ? allTokensMatched : scored;

  return bestPool
    .sort((a, b) => b.matchedCount - a.matchedCount || b.score - a.score)
    .slice(0, 8)
    .map((s) => s.brand);
}

function isSafeHttpsUrl(raw?: string | null): string | null {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function looksLikeDirectImageUrl(url: string): boolean {
  return (
    /\.(jpe?g|png|webp|avif)(\?|$)/i.test(url) ||
    /media-amazon\.com|bbystatic\.com|cdn-apple\.com|cdsassets\.apple\.com|walmartimages\.com|scene7\.com|static\.nike\.com|assets\.adidas\.com|shopify\.com\/s\/files|mm\.bing\.net\/th/i.test(url)
  );
}

async function fetchProductImageCandidatesFromWeb(
  productName: string,
  storeName: string
): Promise<Array<{ img: string | null; thumb: string | null }>> {
  const ua =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

  const cleanProduct = String(productName || '')
    .replace(/[—–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanProduct) return [];

  // Build specific keywords from product name so we score title relevance accurately
  const specificTokens = normalizeSearchText(cleanProduct)
    .split(' ')
    .filter(
      (t) =>
        t.length >= 3 &&
        !['product', 'official', 'edition', 'series', 'version', 'original', 'novo', 'new', 'the', 'with', 'com'].includes(t)
    );

  // 1) DuckDuckGo JSON Image Search (vqd -> i.js): returns exact per-item JSON + Microsoft API-cached thumbnails
  try {
    const queryStr = cleanProduct.length < 12 && storeName ? `${cleanProduct} ${storeName}` : cleanProduct;
    const encodedQ = encodeURIComponent(queryStr);
    const vqdResp = await fetch(`https://duckduckgo.com/?q=${encodedQ}&iax=images&ia=images`, {
      headers: { 'User-Agent': ua, Accept: 'text/html' },
      signal: AbortSignal.timeout(2200),
    });
    if (vqdResp.ok) {
      const vqdHtml = await vqdResp.text();
      const vqd = vqdHtml.match(/vqd=['"]?([0-9-]+)['"]?/)?.[1];
      if (vqd) {
        const jsonResp = await fetch(
          `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodedQ}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`,
          {
            headers: {
              'User-Agent': ua,
              Accept: 'application/json',
              Referer: 'https://duckduckgo.com/',
            },
            signal: AbortSignal.timeout(2400),
          }
        );
        if (jsonResp.ok) {
          const payload = (await jsonResp.json()) as {
            results?: Array<{
              title?: string;
              image?: string;
              thumbnail?: string;
              width?: number;
              height?: number;
            }>;
          };
          const candidates = (payload.results || [])
            .slice(0, 12)
            .map((entry, idx) => {
              const img = isSafeHttpsUrl(entry.image);
              const thumb = isSafeHttpsUrl(entry.thumbnail);
              if (!img && !thumb) return null;
              if (img && /\.svg(\?|$)|sprite|favicon|logo/i.test(img)) return null;
              if ((entry.width && entry.width < 140) || (entry.height && entry.height < 140)) return null;

              const titleNorm = normalizeSearchText(`${entry.title || ''} ${img || ''}`);
              let score = Math.max(0, 6 - idx); // preserve search rank weight
              for (const tok of specificTokens) {
                if (titleNorm.includes(tok)) score += 4;
              }
              if (
                img &&
                /media-amazon\.com|bbystatic\.com|apple\.com|walmartimages\.com|scene7\.com|nike\.com|adidas\.com|shopify\.com|funko\.com|idealo\.com|sephora\.com|ebayimg\.com/i.test(
                  img
                )
              ) {
                score += 3;
              }
              return { img, thumb, score };
            })
            .filter(Boolean) as Array<{ img: string | null; thumb: string | null; score: number }>;

          candidates.sort((a, b) => b.score - a.score);
          return candidates.slice(0, 6).map(({ img, thumb }) => ({ img, thumb }));
        }
      }
    }
  } catch {}

  return [];
}

export function buildLocationMapUrls(placeName: string, address: string, lat: number | null, lon: number | null) {
  const cleanName = String(placeName || '').trim();
  const cleanAddr = String(address || '').trim();
  const fullLabel = [cleanName, cleanAddr].filter(Boolean).join(', ') || 'Orlando, FL';

  const embedQuery = cleanAddr ? fullLabel : lat != null && lon != null ? `${lat},${lon}` : fullLabel;
  const embedUrl = `https://maps.google.com/maps?q=${encodeURIComponent(embedQuery)}&z=15&output=embed&hl=pt-BR`;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullLabel)}`;
  const appleMapsUrl =
    lat != null && lon != null
      ? `https://maps.apple.com/?q=${encodeURIComponent(cleanName || fullLabel)}&address=${encodeURIComponent(cleanAddr || fullLabel)}&ll=${lat},${lon}`
      : `https://maps.apple.com/?q=${encodeURIComponent(fullLabel)}`;

  return { embedUrl, googleMapsUrl, appleMapsUrl };
}

async function geocodeAddressNominatim(
  placeName: string,
  address: string
): Promise<{ lat: number | null; lon: number | null }> {
  const queries = [
    String(address || '').trim(),
    `${placeName} ${address}`.trim(),
  ].filter((q) => q.length >= 4);

  for (const q of queries) {
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`,
        {
          headers: {
            'User-Agent': 'KorePayConcierge/1.0 (https://lcweb3.vercel.app)',
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(2200),
        }
      );
      if (!resp.ok) continue;
      const rows = (await resp.json()) as Array<{ lat?: string; lon?: string }>;
      if (Array.isArray(rows) && rows[0]?.lat && rows[0]?.lon) {
        const lat = Number(rows[0].lat);
        const lon = Number(rows[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          return { lat, lon };
        }
      }
    } catch {}
  }
  return { lat: null, lon: null };
}

const GROQ_TOOLS: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: 'browser_search',
  },
  {
    type: 'function',
    function: {
      name: 'get_account_summary',
      description: 'Obtém o resumo completo e atualizado da conta do usuário (saldos USD/BRL, status KYC, cartão Visa, endereços de depósito, segurança, código de indicação e totais acumulados).',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_analytics',
      description: 'Analisa gastos, entradas, média diária, distribuição por categoria (Compras, Alimentação, Transporte, Outros) e ranking de principais estabelecimentos no período. Renderiza cards visuais com ícones das marcas.',
      parameters: {
        type: 'object',
        properties: {
          days: { type: 'number', description: 'Período em dias: 7, 30, 90 ou 365. Padrão 30.' },
          category: { type: 'string', description: 'Opcional: filtrar por categoria (Compras, Alimentação, Transporte, Outros).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_transactions',
      description: 'Busca transações específicas do extrato do usuário por nome da loja, cidade/país, direção (in/out) ou período, renderizando lista visual com ícones das marcas.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Texto para buscar (ex: Best Buy, Ross, Orlando, Uber, USDT).' },
          direction: { type: 'string', enum: ['all', 'in', 'out'], description: 'Filtrar por entradas (in), saídas (out) ou todas (all).' },
          days: { type: 'number', description: 'Opcional: limitar aos últimos N dias.' },
          limit: { type: 'number', description: 'Quantidade máxima de itens (padrão 8, máximo 15).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_brands_and_places',
      description: 'Busca marcas e estabelecimentos suportados (EUA, Europa, luxo, outlets, companhias aéreas, trens, restaurantes, turismo) e renderiza cards visuais com os ícones reais das marcas. Se o usuário perguntar de uma marca específica, passe apenas o nome dessa marca em query.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Nome da marca específica (ex: Ross, Best Buy) ou categoria/destino (ex: outlets orlando, supermercados europa, companhias aereas).' },
          region: { type: 'string', enum: ['ALL', 'US', 'EU', 'BR', 'GLOBAL'], description: 'Região opcional.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_korepay_products',
      description: 'Busca produtos, taxas, limites e funcionalidades financeiras da KorePay e renderiza cards interativos.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Termo opcional (ex: cartao, taxas, pix, deposito, seguranca, convite).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_brand_card',
      description: 'Renderiza um card visual personalizado com ícones reais de marcas ou unidades específicas mencionadas na resposta (ex: unidades da Ross em Orlando com endereço em note, roteiro de lojas ou marcas recomendadas).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Título do card visual.' },
          subtitle: { type: 'string', description: 'Subtítulo opcional.' },
          brands: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'Nome da marca ou unidade (ex: Ross Dress for Less · Millenia).' },
                descriptor: { type: 'string', description: 'Descritor da marca para exibir o logo oficial (ex: ROSS STORE, BEST BUY, NIKE, APPLE STORE, TARGET, LOUIS VUITTON).' },
                tag: { type: 'string', description: 'Tag curta opcional (ex: Orlando · I-Drive, Tax Free, Outlet).' },
                note: { type: 'string', description: 'Endereço real, destaque ou observação útil.' },
                amountUsd: { type: 'number' },
              },
              required: ['name', 'descriptor'],
            },
          },
        },
        required: ['title', 'brands'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_commerce_products',
      description: 'Renderiza cards visuais de produtos reais de comércio com FOTO individual do produto, preço, logo da loja e link. Use SEMPRE que o usuário pesquisar, comparar ou pedir sugestões de produtos para comprar (eletrônicos, colecionáveis, tênis, roupas, malas, perfumes, acessórios, etc.), após consultar preços reais via browser_search.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Título da vitrine (ex: Tênis Nike de corrida nos EUA).' },
          subtitle: { type: 'string', description: 'Subtítulo curto opcional (ex: Preços médios pesquisados em lojas oficiais).' },
          items: {
            type: 'array',
            description: 'Lista de 2 a 4 produtos reais distintos.',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'Nome completo, marca e modelo exato do produto (ex: Funko Pop! Animation Chainsaw Man Denji #1678).' },
                price: { type: 'string', description: 'Preço pesquisado (ex: $19.99 ou €229).' },
                store: { type: 'string', description: 'Nome da loja onde encontrar (ex: Best Buy, Apple Store, Amazon, Nike, Ross Dress for Less).' },
                storeDescriptor: { type: 'string', description: 'Descritor para o ícone da loja (ex: BEST BUY, APPLE STORE, AMAZON, NIKE, ROSS STORE, TARGET, WAL-MART, SEPHORA).' },
                highlight: { type: 'string', description: 'Resumo curto de 1 linha sobre diferencial, cor ou edição.' },
                imageUrl: { type: 'string', description: 'Opcional: URL https direta exclusiva da foto deste produto específico (NUNCA repita a mesma URL entre produtos diferentes).' },
                productUrl: { type: 'string', description: 'URL https da página do produto ou loja encontrada na busca.' },
              },
              required: ['name', 'store', 'storeDescriptor'],
            },
          },
        },
        required: ['title', 'items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'render_location_map',
      description: 'Geocodifica endereços reais e renderiza um card de MAPA INTERATIVO (iframe embutido + botões Abrir no Google Maps e Abrir no Apple Maps). Use OBRIGATORIAMENTE sempre que o usuário pedir endereço, localização, onde fica uma loja/shopping/outlet ou unidades de uma marca em uma cidade.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Título do card de mapa (ex: Best Buy · Orlando ou Unidades Ross Dress for Less · Orlando).' },
          subtitle: { type: 'string', description: 'Subtítulo opcional (ex: Toque para alternar no mapa ou abrir rota).' },
          locations: {
            type: 'array',
            description: 'Lista de 1 a 4 endereços reais verificados via browser_search.',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string', description: 'Nome da loja e unidade/shopping (ex: Best Buy · Millenia).' },
                storeDescriptor: { type: 'string', description: 'Descritor para logo oficial (ex: BEST BUY, ROSS STORE, APPLE STORE, TARGET, WAL-MART, NIKE, PRIMARK, EL CORTE INGLES).' },
                address: { type: 'string', description: 'Endereço postal completo com número, rua, cidade, estado/CEP e país (ex: 4155 Millenia Blvd, Orlando, FL 32839, USA).' },
                tag: { type: 'string', description: 'Bairro ou shopping curto (ex: Millenia Mall, International Drive).' },
                phone: { type: 'string', description: 'Telefone opcional se encontrado.' },
                hours: { type: 'string', description: 'Horário de funcionamento resumido opcional.' },
                note: { type: 'string', description: 'Dica rápida útil da unidade (estacionamento, Tax Free, setores).' },
              },
              required: ['name', 'storeDescriptor', 'address'],
            },
          },
        },
        required: ['title', 'locations'],
      },
    },
  },
];

async function loadAssistantUserContext(userId: string) {
  const allUsers = await getAllUsers();
  const matchedUser = allUsers.find((u: any) => String(u.id) === String(userId)) || null;
  if (!matchedUser) return null;

  const kd = matchedUser.kyc_data || {};
  const username = String(matchedUser.username || kd.username || '').replace(/^@/, '').trim();
  const fullName = String(matchedUser.full_name || kd.fullName || kd.name || '').trim();
  const email = String(kd.real_email || kd.email || matchedUser.email || '').trim();
  const rainUid = matchedUser.rain_user_id;
  const rainApiUrl = process.env.RAIN_API_URL || '';
  const rainApiKey = process.env.RAIN_API_KEY || '';
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const hasValidRainUid = Boolean(rainApiUrl && rainApiKey && rainUid && uuidRegex.test(String(rainUid)));

  const [balance, rawTxs, prefs, cardsList, inviteReg] = await Promise.all([
    getUserBalance(userId).catch(() => ({ available: 0, card_pending: 0, card_posted: 0, fees: 0, due: 0 })),
    getUserTransactions(userId).catch(() => []),
    getUserPrefs(userId).catch(() => ({ lang: 'pt-BR' as const })),
    (async () => {
      if (!hasValidRainUid) return [];
      try {
        const r = await fetch(`${rainApiUrl}/issuing/cards?userId=${encodeURIComponent(String(rainUid))}`, {
          method: 'GET',
          headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(4500),
        });
        if (r.ok) {
          const j = await r.json();
          return Array.isArray(j) ? j : (j?.cards || j?.data || []);
        }
      } catch {}
      return [];
    })(),
    getInviteRegistry().catch(() => null),
  ]);

  let tronAddress: string | null = kd.tron_deposit_address || null;
  if (!tronAddress) {
    try {
      tronAddress = deriveTronDepositAddress(userId).address;
    } catch {}
  }

  const cleanTxs: NormalizedTx[] = (rawTxs || [])
    .filter((t: any) => {
      const desc = String(t?.description || t?.rawDescription || '');
      if (/^\[[A-Z0-9_]+_JSON(?:[:\]])/.test(desc)) return false;
      if (t.kind === 'card_declined' || t.status === 'DECLINED' || Number(t.impact ?? 0) === 0) return false;
      return true;
    })
    .map((t: any) => {
      const tsMs = typeof t.timestamp === 'number' ? t.timestamp : new Date(t.timestamp || 0).getTime();
      const impact = Number(t.impact ?? 0);
      const amountUsd = typeof t.displayAmount === 'number' && t.displayAmount > 0 ? t.displayAmount : Math.abs(impact);
      const kind = String(t.kind || '');
      const isInflow = impact > 0 || kind === 'deposit' || kind === 'card_refund';
      const description = String(t.description || 'Transação');
      return {
        id: String(t.id),
        timestampMs: tsMs,
        timestampIso: new Date(tsMs).toISOString(),
        kind,
        status: String(t.status || 'COMPLETED'),
        impactUsd: impact,
        amountUsd: Number(amountUsd.toFixed(2)),
        isInflow,
        description,
        cardLast4: t.cardLast4 || null,
        merchantCity: t.merchantCity || null,
        merchantCountry: t.merchantCountry || null,
        category: classifyTxCategory(description, kind),
      };
    })
    .sort((a, b) => b.timestampMs - a.timestampMs);

  const deposits = cleanTxs.filter((t) => t.isInflow);
  const outflows = cleanTxs.filter((t) => !t.isInflow);
  const totalDepositedUsdt = Number(deposits.reduce((acc, t) => acc + t.amountUsd, 0).toFixed(2));
  const totalCardSpentUsdt = Number(
    outflows.filter((t) => t.kind.startsWith('card_')).reduce((acc, t) => acc + t.amountUsd, 0).toFixed(2)
  );
  const totalOutUsdt = Number(outflows.reduce((acc, t) => acc + t.amountUsd, 0).toFixed(2));

  const safeCards = (Array.isArray(cardsList) ? cardsList : []).map((c: any) => ({
    last4: c.last4 || null,
    status: String(c.status || 'unknown'),
    type: c.type || 'virtual',
    limitUsd: c.limit?.amount != null ? Number(c.limit.amount) / 100 : null,
  }));

  let inviteCode: string | null = null;
  let referralsCount = 0;
  const referralsGoal = 10;
  if (inviteReg?.codes) {
    const owned = Object.values(inviteReg.codes).find(
      (entry: any) => String(entry?.ownerUserId || '') === String(userId)
    ) as any;
    if (owned?.code) {
      inviteCode = String(owned.code);
      referralsCount = Array.isArray(owned.usedBy) ? owned.usedBy.length : Number(owned.uses || 0);
    }
  }
  if (!inviteCode) {
    inviteCode = buildDefaultUserCode({ id: userId, username, full_name: fullName, email });
  }

  const sec = (prefs as any)?.securityPrefs || {};

  return {
    profile: {
      userId,
      fullName: fullName || username || 'Usuário',
      username,
      email,
      kycStatus: String(matchedUser.kyc_status || 'PENDING').toUpperCase(),
    },
    balances: {
      availableUsdt: Number(((balance as any)?.available || 0).toFixed(2)),
      pendingHoldUsdt: Number(((balance as any)?.card_pending || 0).toFixed(2)),
      totalUsdt: Number((((balance as any)?.available || 0) + ((balance as any)?.card_pending || 0)).toFixed(2)),
    },
    depositAddresses: {
      solana: matchedUser.solana_address || kd.solana_deposit_address || null,
      tron: tronAddress,
    },
    cards: safeCards,
    invites: { code: inviteCode, referralsCount, goal: referralsGoal },
    security: {
      biometricEnabled: Boolean(sec.biometricEnabled),
      hasPinConfigured: Boolean(sec.pinHash),
      email2faEnabled: Boolean(sec.email2faEnabled),
      maxPerTransferUsd: sec.maxPerTransferUsd ?? null,
    },
    stats: {
      totalDepositedUsdt,
      totalCardSpentUsdt,
      totalOutUsdt,
      transactionsCount: cleanTxs.length,
    },
    transactions: cleanTxs,
  };
}

export async function aiAssistantHandler(req: VercelRequest, res: VercelResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Use POST.' });
  }

  const auth = await requireAuth(req, res);
  if (!auth) return;

  const groqKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!groqKey) {
    return res.status(503).json({ error: 'GROQ_API_KEY não configurada no servidor.' });
  }

  try {
    const ctx = await loadAssistantUserContext(auth.userId);
    if (!ctx) {
      return res.status(404).json({ error: 'Conta não encontrada.' });
    }

    const body = req.body || {};
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const displayCurrency: 'USD' | 'BRL' = body.displayCurrency === 'BRL' ? 'BRL' : 'USD';
    const usdBrlRate = Number(body.usdBrlRate) > 0 ? Number(body.usdBrlRate) : 5.8;

    const userHistory: Array<{ role: 'user' | 'assistant'; content: string }> = rawMessages
      .filter((m: any) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-10)
      .map((m: any) => ({
        role: m.role,
        content: m.content.trim().slice(0, 1800),
      }))
      .filter((m: any) => m.content.length > 0);

    if (userHistory.length === 0) {
      return res.status(400).json({ error: 'Envie uma mensagem para o assistente.' });
    }

    const widgets: AssistantWidget[] = [];
    const toolsUsed: string[] = [];
    const searchImagesPool: string[] = [];
    const webSources: Array<{ title: string; url: string; domain: string }> = [];

    const executeTool = async (name: string, args: Record<string, any>): Promise<Record<string, any>> => {
      toolsUsed.push(name);

      if (name === 'get_account_summary') {
        const primaryCard = ctx.cards.find((c) => c.status.toLowerCase() === 'active') || ctx.cards[0] || null;
        widgets.push({
          type: 'account_summary',
          title: `Resumo da conta · @${ctx.profile.username}`,
          availableUsdt: ctx.balances.availableUsdt,
          pendingHoldUsdt: ctx.balances.pendingHoldUsdt,
          totalCardSpentUsdt: ctx.stats.totalCardSpentUsdt,
          totalDepositedUsdt: ctx.stats.totalDepositedUsdt,
          kycStatus: ctx.profile.kycStatus,
          cardLast4: primaryCard?.last4 || null,
          inviteCode: ctx.invites.code,
          referralsCount: ctx.invites.referralsCount,
          referralsGoal: ctx.invites.goal,
        });
        return {
          profile: ctx.profile,
          balances: {
            ...ctx.balances,
            availableBrlApprox: Number((ctx.balances.availableUsdt * usdBrlRate).toFixed(2)),
          },
          cards: ctx.cards,
          invites: ctx.invites,
          security: ctx.security,
          stats: ctx.stats,
          depositAddresses: ctx.depositAddresses,
        };
      }

      if (name === 'get_spending_analytics') {
        const days = [7, 30, 90, 365].includes(Number(args.days)) ? Number(args.days) : 30;
        const catFilter = typeof args.category === 'string' ? args.category.trim().toLowerCase() : '';
        const cutoff = Date.now() - days * 86_400_000;
        const periodTxs = ctx.transactions.filter((t) => t.timestampMs >= cutoff);

        let totalInUsd = 0;
        let totalSpentUsd = 0;
        const catTotals: Record<string, number> = { Compras: 0, Alimentação: 0, Transporte: 0, Outros: 0 };
        const merchantMap = new Map<string, { name: string; descriptor: string; category: string; count: number; totalUsd: number }>();

        for (const tx of periodTxs) {
          if (tx.isInflow) {
            totalInUsd += tx.amountUsd;
            continue;
          }
          if (catFilter && tx.category.toLowerCase() !== catFilter) continue;
          totalSpentUsd += tx.amountUsd;
          catTotals[tx.category] = (catTotals[tx.category] || 0) + tx.amountUsd;
          const mg = normalizeMerchantLabel(tx.description);
          const prev = merchantMap.get(mg.key);
          if (prev) {
            prev.count += 1;
            prev.totalUsd += tx.amountUsd;
          } else {
            merchantMap.set(mg.key, {
              name: mg.name,
              descriptor: tx.description,
              category: tx.category,
              count: 1,
              totalUsd: tx.amountUsd,
            });
          }
        }

        const categories = (['Compras', 'Alimentação', 'Transporte', 'Outros'] as const)
          .map((c) => ({
            name: c,
            amountUsd: Number((catTotals[c] || 0).toFixed(2)),
            pct: totalSpentUsd > 0 ? Math.round(((catTotals[c] || 0) / totalSpentUsd) * 100) : 0,
          }))
          .filter((c) => c.amountUsd > 0);

        const topMerchants = Array.from(merchantMap.values())
          .sort((a, b) => b.totalUsd - a.totalUsd)
          .slice(0, 6)
          .map((m) => ({
            ...m,
            totalUsd: Number(m.totalUsd.toFixed(2)),
            pct: totalSpentUsd > 0 ? Math.round((m.totalUsd / totalSpentUsd) * 100) : 0,
          }));

        widgets.push({
          type: 'spending_breakdown',
          title: catFilter ? `Gastos em ${args.category} (${days} dias)` : `Análise dos últimos ${days} dias`,
          days,
          totalSpentUsd: Number(totalSpentUsd.toFixed(2)),
          totalInUsd: Number(totalInUsd.toFixed(2)),
          dailyAvgUsd: Number((totalSpentUsd / Math.max(1, days)).toFixed(2)),
          txCount: periodTxs.length,
          categories,
        });

        if (topMerchants.length > 0) {
          widgets.push({
            type: 'merchant_ranking',
            title: `Principais marcas (${days} dias)`,
            items: topMerchants,
          });
        }

        return {
          days,
          totalSpentUsd: Number(totalSpentUsd.toFixed(2)),
          totalInUsd: Number(totalInUsd.toFixed(2)),
          dailyAvgUsd: Number((totalSpentUsd / Math.max(1, days)).toFixed(2)),
          txCount: periodTxs.length,
          categories,
          topMerchants,
        };
      }

      if (name === 'search_transactions') {
        const q = String(args.query || '').trim().toLowerCase();
        const dir = args.direction === 'in' || args.direction === 'out' ? args.direction : 'all';
        const days = Number(args.days) > 0 ? Number(args.days) : 0;
        const limit = Math.max(1, Math.min(15, Number(args.limit) || 8));
        const cutoff = days > 0 ? Date.now() - days * 86_400_000 : 0;

        const matched = ctx.transactions.filter((tx) => {
          if (cutoff && tx.timestampMs < cutoff) return false;
          if (dir === 'in' && !tx.isInflow) return false;
          if (dir === 'out' && tx.isInflow) return false;
          if (q) {
            const hay = `${tx.description} ${tx.category} ${tx.merchantCity || ''} ${tx.merchantCountry || ''} ${tx.cardLast4 || ''}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          return true;
        });

        const slice = matched.slice(0, limit);
        const sumUsd = Number(matched.reduce((acc, t) => acc + t.amountUsd, 0).toFixed(2));

        if (slice.length > 0) {
          widgets.push({
            type: 'transaction_list',
            title: q ? `Transações · "${args.query}"` : 'Transações encontradas',
            items: slice.map((t) => ({
              id: t.id,
              description: t.description,
              timestamp: t.timestampIso,
              amountUsd: t.amountUsd,
              isInflow: t.isInflow,
              cardLast4: t.cardLast4,
              status: t.status,
            })),
          });
        }

        return {
          totalMatches: matched.length,
          sumUsd,
          items: slice.map((t) => ({
            description: t.description,
            date: t.timestampIso.slice(0, 10),
            amountUsd: t.amountUsd,
            direction: t.isInflow ? 'in' : 'out',
            category: t.category,
            cardLast4: t.cardLast4,
          })),
        };
      }

      if (name === 'search_brands_and_places') {
        const q = String(args.query || '').trim();
        const region = String(args.region || 'ALL').toUpperCase();
        const matched = filterBrandsCatalog(q, region);
        const list = matched.length > 0 ? matched : BRAND_CATALOG.slice(0, 6);
        const isSingleBrand = list.length === 1;

        widgets.push({
          type: 'brand_showcase',
          title: isSingleBrand
            ? list[0].name
            : q
            ? `Marcas selecionadas · ${q}`
            : 'Marcas reconhecidas na KorePay',
          subtitle: isSingleBrand
            ? 'Aceita pagamento com seu Cartão Visa KorePay'
            : 'Identificadas automaticamente no seu extrato e Insights',
          brands: list.map((b) => ({
            name: b.name,
            descriptor: b.descriptor,
            tag: `${b.region} · ${b.category}`,
            note: b.note,
          })),
        });

        return {
          count: list.length,
          brands: list.map((b) => ({ name: b.name, region: b.region, category: b.category, note: b.note })),
        };
      }

      if (name === 'search_korepay_products') {
        const q = String(args.query || '').trim().toLowerCase();
        const matched = KOREPAY_PRODUCTS.filter((p) => {
          if (!q) return true;
          const hay = `${p.name} ${p.tag} ${p.description} ${p.fee} ${p.keywords}`.toLowerCase();
          return q.split(/\s+/).some((tok) => tok.length >= 2 && hay.includes(tok));
        });
        const list = matched.length > 0 ? matched : KOREPAY_PRODUCTS;
        widgets.push({
          type: 'product_cards',
          title: 'Produtos e recursos KorePay',
          products: list.map(({ keywords: _kw, ...rest }) => rest),
        });
        return { products: list.map(({ keywords: _kw, ...rest }) => rest) };
      }

      if (name === 'render_brand_card') {
        const brands = Array.isArray(args.brands)
          ? args.brands.slice(0, 8).map((b: any) => ({
              name: String(b?.name || 'Marca'),
              descriptor: String(b?.descriptor || b?.name || 'STORE'),
              tag: b?.tag ? String(b.tag) : undefined,
              note: b?.note ? String(b.note) : undefined,
              amountUsd: typeof b?.amountUsd === 'number' ? Number(b.amountUsd.toFixed(2)) : undefined,
            }))
          : [];
        if (brands.length > 0) {
          widgets.push({
            type: 'brand_showcase',
            title: String(args.title || 'Marcas em destaque'),
            subtitle: args.subtitle ? String(args.subtitle) : undefined,
            brands,
          });
        }
        return { rendered: brands.length };
      }

      if (name === 'render_commerce_products') {
        const rawItems = Array.isArray(args.items) ? args.items.slice(0, 4) : [];

        // Detect duplicated candidate imageUrls passed by the model so we never repeat one hero image across products
        const candidateCounts = new Map<string, number>();
        for (const it of rawItems) {
          const c = isSafeHttpsUrl(it?.imageUrl);
          if (c) candidateCounts.set(c, (candidateCounts.get(c) || 0) + 1);
        }

        const usedImageUrls = new Set<string>();
        const enriched: Array<{
          name: string;
          price?: string;
          store: string;
          storeDescriptor: string;
          highlight?: string;
          imageUrl: string | null;
          fallbackImageUrl: string | null;
          productUrl: string | null;
        }> = [];

        // Fetch candidate lists in parallel, then deterministically pick unique images per product
        const webLookups = await Promise.all(
          rawItems.map((item: any) =>
            fetchProductImageCandidatesFromWeb(
              String(item?.name || 'Produto').trim(),
              String(item?.store || 'Loja').trim()
            )
          )
        );

        for (let idx = 0; idx < rawItems.length; idx++) {
          const item = rawItems[idx];
          const prodName = String(item?.name || 'Produto').trim();
          const store = String(item?.store || 'Loja').trim();
          const storeDescriptor = String(item?.storeDescriptor || store || 'STORE').trim();
          const price = item?.price ? String(item.price).trim() : undefined;
          const highlight = item?.highlight ? String(item.highlight).trim() : undefined;

          const candidateImg = isSafeHttpsUrl(item?.imageUrl);
          const candidateLink = isSafeHttpsUrl(item?.productUrl);
          const candidateList = webLookups[idx] || [];
          const pickedWeb = candidateList.find(
            (c) =>
              (!c.img || !usedImageUrls.has(c.img)) &&
              (!c.thumb || !usedImageUrls.has(c.thumb))
          ) || { img: null, thumb: null };

          const webPrimary = pickedWeb.img || pickedWeb.thumb || null;
          const webFallback =
            pickedWeb.thumb && pickedWeb.thumb !== webPrimary ? pickedWeb.thumb : null;

          const isCandidateUnique = Boolean(
            candidateImg &&
              (candidateCounts.get(candidateImg) || 0) === 1 &&
              !usedImageUrls.has(candidateImg)
          );
          const nameToks = normalizeSearchText(prodName)
            .split(' ')
            .filter((t) => t.length >= 4);
          const candidateMatchesSlug = Boolean(
            candidateImg &&
              isCandidateUnique &&
              looksLikeDirectImageUrl(candidateImg) &&
              nameToks.some((t) => normalizeSearchText(candidateImg).includes(t))
          );

          const primaryImg =
            webPrimary ||
            (candidateMatchesSlug ? candidateImg : null) ||
            webFallback ||
            null;
          const fallbackImg =
            webFallback && webFallback !== primaryImg
              ? webFallback
              : candidateMatchesSlug && candidateImg !== primaryImg
              ? candidateImg
              : null;

          if (primaryImg) usedImageUrls.add(primaryImg);
          if (fallbackImg) usedImageUrls.add(fallbackImg);

          const productUrl =
            candidateLink ||
            `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(`${prodName} ${store}`)}`;

          enriched.push({
            name: prodName,
            price,
            store,
            storeDescriptor,
            highlight,
            imageUrl: primaryImg,
            fallbackImageUrl: fallbackImg,
            productUrl,
          });
        }

        if (enriched.length > 0) {
          widgets.push({
            type: 'commerce_products',
            title: String(args.title || 'Produtos encontrados'),
            subtitle: args.subtitle ? String(args.subtitle) : undefined,
            items: enriched,
          });
        }

        return {
          rendered: enriched.length,
          products: enriched.map((p) => ({ name: p.name, price: p.price, store: p.store })),
        };
      }

      if (name === 'render_location_map') {
        const rawLocations = Array.isArray(args.locations) ? args.locations.slice(0, 4) : [];
        const resolvedLocations = await Promise.all(
          rawLocations.map(async (loc: any) => {
            const locName = String(loc?.name || 'Loja').trim();
            const storeDescriptor = String(loc?.storeDescriptor || locName || 'STORE').trim();
            const address = String(loc?.address || '').trim();
            const tag = loc?.tag ? String(loc.tag).trim() : undefined;
            const phone = loc?.phone ? String(loc.phone).trim() : undefined;
            const hours = loc?.hours ? String(loc.hours).trim() : undefined;
            const note = loc?.note ? String(loc.note).trim() : undefined;

            const geo = await geocodeAddressNominatim(locName, address);
            const urls = buildLocationMapUrls(locName, address, geo.lat, geo.lon);

            return {
              name: locName,
              storeDescriptor,
              address,
              tag,
              phone,
              hours,
              note,
              lat: geo.lat,
              lon: geo.lon,
              ...urls,
            };
          })
        );

        const valid = resolvedLocations.filter((l) => l.address.length > 0);
        if (valid.length > 0) {
          widgets.push({
            type: 'location_map',
            title: String(args.title || valid[0].name),
            subtitle: args.subtitle ? String(args.subtitle) : undefined,
            locations: valid,
          });
        }

        return {
          rendered: valid.length,
          locations: valid.map((l) => ({ name: l.name, address: l.address, lat: l.lat, lon: l.lon })),
        };
      }

      return { error: `Ferramenta desconhecida: ${name}` };
    };

    const systemPrompt = [
      'Você é o Concierge de Compras & Conta da KorePay.',
      'Responda sempre em português do Brasil com escrita humana, natural, concisa e editorial — sem clichês robóticos ("Com certeza!", "Espero ter ajudado!").',
      `Usuário atual: @${ctx.profile.username} (${ctx.profile.fullName}), moeda preferida ${displayCurrency} (1 USD ≈ R$ ${usdBrlRate.toFixed(2)}).`,
      '',
      'ESCOPO ESTRITO (OBRIGATÓRIO):',
      '- Você conversa EXCLUSIVAMENTE sobre: (1) comércio, compras, pesquisa de produtos, preços, ofertas, marcas, endereços de lojas físicas/online e roteiros de compras em viagem; e (2) a conta KorePay do usuário (saldo, cartão Visa USDT, extrato, gastos, taxas, convites e segurança).',
      '- Se o usuário pedir qualquer assunto fora desse escopo (programação, política, redações, matemática abstrata, saúde, piadas ou curiosidades gerais sem relação com compras/conta), recuse em 1 ou 2 frases educadas explicando que você é dedicado exclusivamente a compras, produtos, lojas e à conta KorePay.',
      '',
      'REGRAS DE PESQUISA WEB & FERRAMENTAS VISUAIS:',
      '- Use `browser_search` de forma rápida e cirúrgica (1 a 2 buscas objetivas) sempre que precisar de endereços reais de lojas, horários, preços atuais ou modelos de produtos.',
      '- ENDEREÇOS, LOCALIZAÇÃO OU UNIDADES DE LOJAS (ex: "endereço da Best Buy em Orlando", "onde fica a Apple Store em Miami", "lojas da Ross em Orlando"): pesquise os endereços reais completos com `browser_search` e chame OBRIGATORIAMENTE `render_location_map` (com 1 a 4 unidades reais e endereço postal completo) para exibir o mapa interativo embutido com botões de Google Maps e Apple Maps. NUNCA misture outras marcas não solicitadas.',
      '- BUSCA DE PRODUTOS (ex: "Funko Pop em Orlando", "iPhone 16 Pro nos EUA", "tênis Nike de corrida", "malas Samsonite"): pesquise modelos e preços reais atuais com `browser_search` e chame OBRIGATORIAMENTE `render_commerce_products` (2 a 4 itens distintos, com nome e modelo completo em `name`) para exibir os cards com a foto individual exata de cada produto, preço e ícone da loja.',
      '- CONTA DO USUÁRIO: use `get_account_summary`, `get_spending_analytics`, `search_transactions` ou `search_korepay_products`. Nunca invente saldos, datas ou transações.',
      '- Formate o texto em Markdown limpo (subtítulos curtos, bullet points claros). Quando um card visual de mapa ou produto já exibir os dados principais, faça apenas uma síntese útil e direta (2 a 4 linhas) sem repetir todos os campos do card.',
    ].join('\n');

    const groq = new Groq({ apiKey: groqKey });
    const conversation: Groq.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...userHistory,
    ];

    const functionOnlyTools = GROQ_TOOLS.filter((t) => t.type === 'function');
    let allowBrowserSearch = true;
    let finalReply = '';

    for (let step = 0; step < 4; step++) {
      let completion: Groq.Chat.Completions.ChatCompletion;
      try {
        completion = await groq.chat.completions.create({
          model: GROQ_MODEL,
          messages: conversation,
          tools: allowBrowserSearch ? GROQ_TOOLS : functionOnlyTools,
          tool_choice: 'auto',
          reasoning_effort: 'low',
          ...(allowBrowserSearch ? { search_settings: { include_images: true } } : {}),
          temperature: 0.25,
          max_completion_tokens: 1150,
        });
      } catch (apiErr: any) {
        if (allowBrowserSearch) {
          allowBrowserSearch = false;
          completion = await groq.chat.completions.create({
            model: GROQ_MODEL,
            messages: conversation,
            tools: functionOnlyTools,
            tool_choice: 'auto',
            reasoning_effort: 'low',
            temperature: 0.25,
            max_completion_tokens: 1150,
          });
        } else {
          throw apiErr;
        }
      }

      const msg = completion.choices?.[0]?.message;
      if (!msg) break;

      if (Array.isArray(msg.executed_tools) && msg.executed_tools.length > 0) {
        toolsUsed.push('browser_search');
        for (const execTool of msg.executed_tools) {
          const imgs = execTool?.search_results?.images;
          if (Array.isArray(imgs)) {
            for (const imgUrl of imgs) {
              const safe = isSafeHttpsUrl(imgUrl);
              if (safe && !searchImagesPool.includes(safe)) {
                searchImagesPool.push(safe);
              }
            }
          }
          const sResults = execTool?.search_results?.results;
          if (Array.isArray(sResults)) {
            for (const sr of sResults) {
              const safeUrl = isSafeHttpsUrl(sr?.url);
              if (!safeUrl || webSources.length >= 4) continue;
              let domain = '';
              try {
                domain = new URL(safeUrl).hostname.replace(/^www\./, '');
              } catch {}
              if (domain && !webSources.some((w) => w.domain === domain)) {
                webSources.push({
                  title: String(sr?.title || domain).trim().slice(0, 70),
                  url: safeUrl,
                  domain,
                });
              }
            }
          }
        }
      }

      if (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) {
        conversation.push({
          role: 'assistant',
          content: msg.content || '',
          tool_calls: msg.tool_calls,
        });

        for (const call of msg.tool_calls) {
          const fnName = call.function?.name || '';
          let parsedArgs: Record<string, any> = {};
          try {
            parsedArgs = call.function?.arguments ? JSON.parse(call.function.arguments) : {};
          } catch {}
          const result = await executeTool(fnName, parsedArgs);
          conversation.push({
            role: 'tool',
            tool_call_id: call.id,
            content: JSON.stringify(result),
          });
        }
        continue;
      }

      finalReply = stripGroqCitations(String(msg.content || ''));
      break;
    }

    if (!finalReply) {
      finalReply =
        widgets.length > 0
          ? 'Confira acima os detalhes selecionados para você.'
          : 'Não consegui concluir a consulta agora. Tente novamente em instantes.';
    }

    const uniqueTools = Array.from(new Set(toolsUsed));

    // Build contextual follow-up suggestions tailored to the widgets/tools just used
    const followUps: string[] = [];
    const locWidget = widgets.find((w) => w.type === 'location_map') as
      | Extract<AssistantWidget, { type: 'location_map' }>
      | undefined;
    const prodWidget = widgets.find((w) => w.type === 'commerce_products') as
      | Extract<AssistantWidget, { type: 'commerce_products' }>
      | undefined;

    if (locWidget && locWidget.locations[0]) {
      const mainStore = locWidget.locations[0].name.split('·')[0].trim();
      followUps.push(`Quais produtos valem mais a pena comprar na ${mainStore}?`);
      followUps.push(`Existem outras unidades da ${mainStore} próximas nessa região?`);
    } else if (prodWidget && prodWidget.items[0]) {
      const mainStore = prodWidget.items[0].store;
      followUps.push(`Onde fica o endereço da ${mainStore} mais próxima com mapa?`);
      followUps.push('Compare esses preços com meu saldo disponível na KorePay');
    } else if (uniqueTools.includes('get_account_summary') || uniqueTools.includes('get_spending_analytics')) {
      followUps.push('Mostre minhas últimas compras internacionais no cartão');
      followUps.push('Quais lojas nos EUA têm melhor custo-benefício para eletrônicos?');
    } else {
      followUps.push('Pesquisar produtos em oferta nos EUA com fotos');
      followUps.push('Ver resumo atualizado da minha conta KorePay');
    }

    return res.status(200).json({
      model: GROQ_MODEL,
      reply: finalReply,
      widgets,
      toolsUsed: uniqueTools,
      sources: webSources,
      followUps: followUps.slice(0, 2),
    });
  } catch (err: any) {
    console.error('[AI Assistant] error:', err?.message || err);
    return res.status(500).json({
      error: err?.message || 'Erro ao processar solicitação no Assistente IA.',
    });
  }
}
