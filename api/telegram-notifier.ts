/**
 * Telegram Beacon / Connect Hub Notifier
 * Gerencia o disparo de notificações transacionais via Telegram
 */

import { getUserBalance } from './ledger-service.js';
import { getUserPrefs, SupportedLang } from './_user-prefs-service.js';

function localizeDeclineReason(rawReason: string | undefined, lang: SupportedLang): string {
  const s = String(rawReason || '').trim();
  if (!lang || lang === 'pt-BR') return s || 'Não autorizado';
  const r = s.toLowerCase();

  type L = Exclude<SupportedLang, 'pt-BR'>;
  const pick = (m: Record<L, string>) => m[lang as L] || m['en-US'];

  if (!r || r.includes('não autorizad') || r.includes('not authorized')) {
    return pick({
      'en-US': 'Not authorized by Visa issuer',
      es: 'No autorizada por el emisor Visa',
      fr: 'Non autorisée par l’émetteur Visa',
      de: 'Vom Visa-Aussteller nicht genehmigt',
      it: 'Non autorizzata dall’emittente Visa',
      ru: 'Не авторизовано эмитентом Visa'
    });
  }
  if (r.includes('mcc') || r.includes('categoria do estabelecimento') || r.includes('restricted_merchant') || r.includes('prohibited_merchant')) {
    return pick({
      'en-US': 'Merchant category not supported by Visa issuer (restricted MCC)',
      es: 'Categoría de comercio no admitida por el emisor Visa (MCC restringido)',
      fr: 'Catégorie de commerçant non prise en charge par Visa (MCC restreint)',
      de: 'Händlerkategorie vom Visa-Aussteller nicht unterstützt (eingeschränkter MCC)',
      it: 'Categoria esercente non supportata dall’emittente Visa (MCC limitato)',
      ru: 'Категория продавца не поддерживается эмитентом Visa (ограниченный MCC)'
    });
  }
  if (r.includes('blocked_country') || r.includes('país ou região') || r.includes('sanction')) {
    return pick({
      'en-US': 'Country or region not supported by Visa issuer',
      es: 'País o región no admitida por el emisor Visa',
      fr: 'Pays ou région non pris en charge par Visa',
      de: 'Land oder Region vom Visa-Aussteller nicht unterstützt',
      it: 'Paese o regione non supportata dall’emittente Visa',
      ru: 'Страна или регион не поддерживается эмитентом Visa'
    });
  }
  if (r.includes('blocked_merchant') || r.includes('estabelecimento não permitido')) {
    return pick({
      'en-US': 'Merchant blocked by Visa issuer',
      es: 'Comercio bloqueado por el emisor Visa',
      fr: 'Commerçant bloqué par l’émetteur Visa',
      de: 'Händler vom Visa-Aussteller gesperrt',
      it: 'Esercente bloccato dall’emittente Visa',
      ru: 'Продавец заблокирован эмитентом Visa'
    });
  }
  if (r.includes('insufficient') || r.includes('saldo insuficiente')) {
    return pick({
      'en-US': 'Insufficient balance',
      es: 'Saldo insuficiente',
      fr: 'Solde insuffisant',
      de: 'Unzureichendes Guthaben',
      it: 'Saldo insufficiente',
      ru: 'Недостаточно средств'
    });
  }
  if (r.includes('timeout') || r.includes('tempo limite')) {
    return pick({
      'en-US': 'Terminal timed out (please try again)',
      es: 'Tiempo agotado en la terminal (intenta de nuevo)',
      fr: 'Délai dépassé au terminal (veuillez réessayer)',
      de: 'Zeitüberschreitung am Terminal (bitte erneut versuchen)',
      it: 'Tempo scaduto al terminale (riprova)',
      ru: 'Превышено время ожидания терминала (попробуйте снова)'
    });
  }
  if (r.includes('antifraude') || r.includes('fraud') || r.includes('risk')) {
    return pick({
      'en-US': 'Declined by issuer fraud protection',
      es: 'Rechazada por protección antifraude del emisor',
      fr: 'Refusée par la protection antifraude',
      de: 'Durch Betrugsschutz abgelehnt',
      it: 'Rifiutata dalla protezione antifrode',
      ru: 'Отклонено системой защиты от мошенничества'
    });
  }
  if (r.includes('limite de gastos') || r.includes('spend_limit') || r.includes('limit_exceeded') || r.includes('velocity')) {
    return pick({
      'en-US': 'Card spending limit exceeded',
      es: 'Límite de gasto de la tarjeta excedido',
      fr: 'Plafond de dépenses de la carte dépassé',
      de: 'Kartenausgabenlimit überschritten',
      it: 'Limite di spesa della carta superato',
      ru: 'Превышен лимит расходов по карте'
    });
  }
  if (r.includes('limite operacional') || r.includes('credit limit') || r.includes('collateral')) {
    return pick({
      'en-US': 'Operational limit temporarily exceeded',
      es: 'Límite operativo temporalmente excedido',
      fr: 'Limite opérationnelle temporairement dépassée',
      de: 'Betriebslimit vorübergehend überschritten',
      it: 'Limite operativo temporaneamente superato',
      ru: 'Операционный лимит временно превышен'
    });
  }
  if (r.includes('cartão bloqueado') || r.includes('frozen') || r.includes('card_locked') || /\blocked\b/.test(r) || r.includes('inactive')) {
    return pick({
      'en-US': 'Card frozen or inactive',
      es: 'Tarjeta bloqueada o inactiva',
      fr: 'Carte gelée ou inactive',
      de: 'Karte gesperrt oder inaktiv',
      it: 'Carta bloccata o inattiva',
      ru: 'Карта заморожена или неактивна'
    });
  }
  if (r.includes('cvv') || r.includes('cvc') || r.includes('pin') || r.includes('dados de segurança')) {
    return pick({
      'en-US': 'Incorrect security details (CVV/PIN)',
      es: 'Datos de seguridad incorrectos (CVV/PIN)',
      fr: 'Données de sécurité incorrectes (CVV/PIN)',
      de: 'Falsche Sicherheitsdaten (CVV/PIN)',
      it: 'Dati di sicurezza errati (CVV/PIN)',
      ru: 'Неверные данные безопасности (CVV/PIN)'
    });
  }
  if (r.includes('vencido') || r.includes('expired')) {
    return pick({
      'en-US': 'Card expired or invalid expiry date',
      es: 'Tarjeta vencida o fecha de vencimiento inválida',
      fr: 'Carte expirée ou date d’expiration invalide',
      de: 'Karte abgelaufen oder ungültiges Ablaufdatum',
      it: 'Carta scaduta o data di scadenza non valida',
      ru: 'Срок действия карты истёк'
    });
  }
  return s;
}

export interface EventPayload {
  userId?: string;
  email?: string;
  telegramId?: number;
  event:
    | "TRANSACTION_APPROVED"
    | "TRANSACTION_DECLINED"
    | "KYC_APPROVED"
    | "KYC_PENDING"
    | "KYC_RESET"
    | "CARD_ISSUED"
    | "DEPOSIT_RECEIVED"
    | "WITHDRAWAL_SENT";
  data: {
    fullName?: string;
    amount?: number | string;
    currency?: string;
    merchant?: string;
    reason?: string;
    txHash?: string;
    transactionId?: string;
    explorerUrl?: string;
    network?: string;
    date?: string;
    last4?: string;
    displayName?: string;
    currentBalance?: number | string;
  };
}

const getBeaconApiUrl = () =>
  (process.env.TELEGRAM_BEACON_URL || 'https://atendimentokorepay.lovable.app').replace(/\/+$/, '');

const getBeaconApiKey = () =>
  process.env.TELEGRAM_BEACON_API_KEY || process.env.DISPATCH_API_KEY || 'kp_83Kuj5bzS6tdgS6FYXoUPFlY1zAKG39P';

const getSupabaseUrl = () =>
  process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://elibcknfuogqbiljpofx.supabase.co';

const getSupabaseKey = () =>
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || '';

// Cache em memória para evitar round-trip repetido ao Supabase em webhooks de cartão (0ms)
export const TELEGRAM_USER_CACHE = new Map<string, { telegramId: number; fullName: string }>();

/**
 * Registra uma Promise no contexto `waitUntil` nativo da Vercel (quando disponível)
 * para impedir que a função serverless congele após o `res.status(...).json(...)`.
 */
export function waitUntilVercel(promise: Promise<unknown>): boolean {
  try {
    const sym = Symbol.for('@vercel/request-context');
    const ctx = (globalThis as any)[sym]?.get?.();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(promise.catch(err => console.error('[Telegram Beacon] waitUntil error:', err?.message || err)));
      return true;
    }
  } catch {}
  return false;
}

function extractTelegramInfoFromRow(row: any): { telegramId: number | null; fullName: string } {
  const k = row?.kyc_data || {};
  const rawTid = k.telegram_id ?? k.telegramId ?? row?.telegram_id;
  const tid = Number(rawTid);
  const fullName =
    k.fullName ||
    [k.firstName, k.lastName].filter(Boolean).join(' ') ||
    k.name ||
    k.username ||
    row?.full_name ||
    row?.username ||
    'Titular';
  return {
    telegramId: !isNaN(tid) && tid > 0 ? tid : null,
    fullName
  };
}

function cacheTelegramUser(row: any, cleanQueryId: string, info: { telegramId: number; fullName: string }) {
  if (cleanQueryId) TELEGRAM_USER_CACHE.set(cleanQueryId, info);
  if (row?.id) TELEGRAM_USER_CACHE.set(String(row.id), info);
  if (row?.rain_user_id) TELEGRAM_USER_CACHE.set(String(row.rain_user_id), info);
  if (row?.email) TELEGRAM_USER_CACHE.set(String(row.email), info);
}

/**
 * Busca o telegram_id de um usuário cadastrado no Supabase (aceita Privy DID, user_<id>, rain_user_id, email ou cardId)
 */
export async function resolveUserTelegramId(userIdOrEmail: string): Promise<{ telegramId: number | null; fullName: string }> {
  const cleanId = String(userIdOrEmail || '').trim().replace(/^user_/, '');
  if (!cleanId || cleanId === 'usr_sandbox_default') {
    return { telegramId: null, fullName: 'Titular' };
  }

  if (TELEGRAM_USER_CACHE.has(cleanId)) {
    return TELEGRAM_USER_CACHE.get(cleanId)!;
  }

  const sbUrl = getSupabaseUrl();
  const sbKey = getSupabaseKey();
  if (!sbUrl || !sbKey) {
    return { telegramId: null, fullName: 'Titular' };
  }

  const headers = {
    'apikey': sbKey,
    'Authorization': `Bearer ${sbKey}`
  };

  try {
    const encoded = encodeURIComponent(cleanId);
    const res = await fetch(
      `${sbUrl}/rest/v1/users?or=(id.eq.${encoded},rain_user_id.eq.${encoded},email.eq.${encoded})&select=id,email,rain_user_id,kyc_data`,
      { headers }
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0) {
        let fallbackName = 'Titular';
        for (const row of rows) {
          const info = extractTelegramInfoFromRow(row);
          if (info.fullName && info.fullName !== 'Titular') fallbackName = info.fullName;
          if (info.telegramId) {
            const valid = { telegramId: info.telegramId, fullName: info.fullName };
            cacheTelegramUser(row, cleanId, valid);
            return valid;
          }
        }
        return { telegramId: null, fullName: fallbackName };
      }
    }

    // Fallback: se cleanId for um cardId, busca o dono do cartão na tabela cards
    const cardRes = await fetch(
      `${sbUrl}/rest/v1/cards?id=eq.${encoded}&select=user_id,users(id,email,rain_user_id,kyc_data)`,
      { headers }
    );
    if (cardRes.ok) {
      const cardRows = await cardRes.json();
      if (Array.isArray(cardRows) && cardRows.length > 0) {
        const joinedUser = cardRows[0]?.users;
        if (joinedUser) {
          const info = extractTelegramInfoFromRow(joinedUser);
          if (info.telegramId) {
            const valid = { telegramId: info.telegramId, fullName: info.fullName };
            cacheTelegramUser(joinedUser, cleanId, valid);
            return valid;
          }
        }
        const ownerId = cardRows[0]?.user_id;
        if (ownerId && ownerId !== cleanId) {
          return resolveUserTelegramId(ownerId);
        }
      }
    }
  } catch (err: any) {
    console.warn('[Telegram Beacon] Erro ao resolver telegram_id:', err.message);
  }
  return { telegramId: null, fullName: 'Titular' };
}

/**
 * Renderiza o template HTML oficial correspondente ao evento
 */
export function renderTemplateHtml(payload: EventPayload, lang: SupportedLang = 'pt-BR'): string {
  const { event, data } = payload;
  const fullName = data.fullName || 'Titular';
  const amount = data.amount || '0.00';
  const currency = data.currency || 'USDT';
  const merchant = String(data.merchant || 'Visa Merchant').trim();
  const network = data.network || 'Crypto';
  const cardEnding = data.last4 ? `•••• ${data.last4}` : 'Virtual Visa';

  const balLabels: Record<SupportedLang, string> = {
    'pt-BR': 'Saldo atual',
    'en-US': 'Current balance',
    es: 'Saldo actual',
    fr: 'Solde actuel',
    de: 'Aktueller Kontostand',
    it: 'Saldo attuale',
    ru: 'Текущий баланс'
  };
  const receiptLabels: Record<SupportedLang, string> = {
    'pt-BR': 'Ver comprovante',
    'en-US': 'View receipt',
    es: 'Ver comprobante',
    fr: 'Voir le reçu',
    de: 'Beleg ansehen',
    it: 'Vedi ricevuta',
    ru: 'Посмотреть чек'
  };

  const balanceVal = data.currentBalance !== undefined && data.currentBalance !== null
    ? Number(data.currentBalance).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : null;
  const balanceLine = balanceVal !== null
    ? `\n\n${balLabels[lang] || balLabels['pt-BR']}: <b>$${balanceVal} USDT</b>`
    : '';
  const explorer = data.explorerUrl
    ? `\n<a href="${data.explorerUrl}">${receiptLabels[lang] || receiptLabels['pt-BR']}</a>`
    : '';

  switch (event) {
    case 'TRANSACTION_APPROVED': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `✅ Compra de <b>$${amount} ${currency}</b> em <b>${merchant}</b> aprovada.${balanceLine}`,
        'en-US': `✅ Purchase of <b>$${amount} ${currency}</b> at <b>${merchant}</b> approved.${balanceLine}`,
        es: `✅ Compra de <b>$${amount} ${currency}</b> en <b>${merchant}</b> aprobada.${balanceLine}`,
        fr: `✅ Achat de <b>$${amount} ${currency}</b> chez <b>${merchant}</b> approuvé.${balanceLine}`,
        de: `✅ Kauf über <b>$${amount} ${currency}</b> bei <b>${merchant}</b> genehmigt.${balanceLine}`,
        it: `✅ Acquisto di <b>$${amount} ${currency}</b> presso <b>${merchant}</b> approvato.${balanceLine}`,
        ru: `✅ Покупка на <b>$${amount} ${currency}</b> в <b>${merchant}</b> одобрена.${balanceLine}`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'TRANSACTION_DECLINED': {
      const reason = localizeDeclineReason(data.reason, lang);
      const m: Record<SupportedLang, string> = {
        'pt-BR': `❌ Compra de <b>$${amount} ${currency}</b> em <b>${merchant}</b> recusada (${reason}).${balanceLine}`,
        'en-US': `❌ Purchase of <b>$${amount} ${currency}</b> at <b>${merchant}</b> declined (${reason}).${balanceLine}`,
        es: `❌ Compra de <b>$${amount} ${currency}</b> en <b>${merchant}</b> rechazada (${reason}).${balanceLine}`,
        fr: `❌ Achat de <b>$${amount} ${currency}</b> chez <b>${merchant}</b> refusé (${reason}).${balanceLine}`,
        de: `❌ Kauf über <b>$${amount} ${currency}</b> bei <b>${merchant}</b> abgelehnt (${reason}).${balanceLine}`,
        it: `❌ Acquisto di <b>$${amount} ${currency}</b> presso <b>${merchant}</b> rifiutato (${reason}).${balanceLine}`,
        ru: `❌ Покупка на <b>$${amount} ${currency}</b> в <b>${merchant}</b> отклонена (${reason}).${balanceLine}`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'DEPOSIT_RECEIVED': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `💰 Você recebeu <b>$${amount} ${currency}</b> via <b>${network}</b>.${balanceLine}${explorer}`,
        'en-US': `💰 You received <b>$${amount} ${currency}</b> via <b>${network}</b>.${balanceLine}${explorer}`,
        es: `💰 Recibiste <b>$${amount} ${currency}</b> vía <b>${network}</b>.${balanceLine}${explorer}`,
        fr: `💰 Vous avez reçu <b>$${amount} ${currency}</b> via <b>${network}</b>.${balanceLine}${explorer}`,
        de: `💰 Sie haben <b>$${amount} ${currency}</b> über <b>${network}</b> erhalten.${balanceLine}${explorer}`,
        it: `💰 Hai ricevuto <b>$${amount} ${currency}</b> tramite <b>${network}</b>.${balanceLine}${explorer}`,
        ru: `💰 Вы получили <b>$${amount} ${currency}</b> через <b>${network}</b>.${balanceLine}${explorer}`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'WITHDRAWAL_SENT': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `↗️ Transferência de <b>$${amount} ${currency}</b> enviada via <b>${network}</b>.${balanceLine}${explorer}`,
        'en-US': `↗️ Transfer of <b>$${amount} ${currency}</b> sent via <b>${network}</b>.${balanceLine}${explorer}`,
        es: `↗️ Transferencia de <b>$${amount} ${currency}</b> enviada vía <b>${network}</b>.${balanceLine}${explorer}`,
        fr: `↗️ Virement de <b>$${amount} ${currency}</b> envoyé via <b>${network}</b>.${balanceLine}${explorer}`,
        de: `↗️ Überweisung über <b>$${amount} ${currency}</b> über <b>${network}</b> gesendet.${balanceLine}${explorer}`,
        it: `↗️ Trasferimento di <b>$${amount} ${currency}</b> inviato tramite <b>${network}</b>.${balanceLine}${explorer}`,
        ru: `↗️ Перевод на <b>$${amount} ${currency}</b> отправлен через <b>${network}</b>.${balanceLine}${explorer}`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'KYC_APPROVED': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `✅ <b>Identidade Verificada!</b>\n\nParabéns, <b>${fullName}</b>! Seus documentos foram validados e sua conta KorePay está totalmente liberada.\n\n• Limites de transação ampliados\n• Depósitos e saques ativos\n• Cartão virtual liberado`,
        'en-US': `✅ <b>Identity Verified!</b>\n\nCongratulations, <b>${fullName}</b>! Your documents have been verified and your KorePay account is fully active.\n\n• Higher transaction limits\n• Deposits and withdrawals enabled\n• Virtual Visa card unlocked`,
        es: `✅ <b>¡Identidad Verificada!</b>\n\n¡Felicidades, <b>${fullName}</b>! Tus documentos fueron validados y tu cuenta KorePay está totalmente liberada.\n\n• Límites ampliados\n• Depósitos y retiros activos\n• Tarjeta virtual liberada`,
        fr: `✅ <b>Identité Vérifiée !</b>\n\nFélicitations, <b>${fullName}</b> ! Vos documents ont été validés et votre compte KorePay est pleinement actif.\n\n• Limites augmentées\n• Dépôts et retraits activés\n• Carte virtuelle débloquée`,
        de: `✅ <b>Identität verifiziert!</b>\n\nGlückwunsch, <b>${fullName}</b>! Ihre Dokumente wurden bestätigt und Ihr KorePay-Konto ist vollständig freigeschaltet.\n\n• Höhere Limits\n• Ein- und Auszahlungen aktiv\n• Virtuelle Visa-Karte freigeschaltet`,
        it: `✅ <b>Identità Verificata!</b>\n\nCongratulazioni, <b>${fullName}</b>! I tuoi documenti sono stati verificati e il tuo account KorePay è attivo.\n\n• Limiti aumentati\n• Depositi e prelievi attivi\n• Carta virtuale sbloccata`,
        ru: `✅ <b>Личность подтверждена!</b>\n\nПоздравляем, <b>${fullName}</b>! Ваши документы проверены, и аккаунт KorePay полностью активирован.\n\n• Повышенные лимиты\n• Пополнения и выводы доступны\n• Виртуальная карта Visa открыта`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'CARD_ISSUED': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `💳 <b>Seu Cartão Visa Virtual está Disponível!</b>\n\nOlá, <b>${fullName}</b>! Seu cartão internacional <b>Visa (${cardEnding})</b> já foi emitido e está <b>Ativo</b> na sua conta.\n\nAbra o app KorePay e acesse a aba <b>Cartão</b> para começar a usar!`,
        'en-US': `💳 <b>Your Virtual Visa Card is Ready!</b>\n\nHello, <b>${fullName}</b>! Your international <b>Visa (${cardEnding})</b> card has been issued and is now <b>Active</b>.\n\nOpen the KorePay app and go to the <b>Card</b> tab to view your details and start spending!`,
        es: `💳 <b>¡Tu Tarjeta Visa Virtual está Disponible!</b>\n\n¡Hola, <b>${fullName}</b>! Tu tarjeta internacional <b>Visa (${cardEnding})</b> ya fue emitida y está <b>Activa</b>.\n\nAbre la app KorePay y entra en la pestaña <b>Tarjeta</b> para empezar a usarla.`,
        fr: `💳 <b>Votre Carte Visa Virtuelle est Prête !</b>\n\nBonjour <b>${fullName}</b> ! Votre carte internationale <b>Visa (${cardEnding})</b> est émise et <b>Active</b>.\n\nOuvrez KorePay et allez dans l’onglet <b>Carte</b> pour commencer à l’utiliser.`,
        de: `💳 <b>Ihre virtuelle Visa-Karte ist bereit!</b>\n\nHallo <b>${fullName}</b>! Ihre internationale <b>Visa-Karte (${cardEnding})</b> wurde ausgestellt und ist jetzt <b>Aktiv</b>.\n\nÖffnen Sie KorePay und gehen Sie zum Tab <b>Karte</b>, um sie zu nutzen.`,
        it: `💳 <b>La tua Carta Visa Virtuale è Pronta!</b>\n\nCiao <b>${fullName}</b>! La tua carta internazionale <b>Visa (${cardEnding})</b> è stata emessa ed è <b>Attiva</b>.\n\nApri KorePay e vai nella scheda <b>Carta</b> per iniziare a usarla.`,
        ru: `💳 <b>Ваша виртуальная карта Visa готова!</b>\n\nЗдравствуйте, <b>${fullName}</b>! Ваша международная карта <b>Visa (${cardEnding})</b> выпущена и <b>Активна</b>.\n\nОткройте приложение KorePay → вкладка <b>Карта</b>, чтобы начать пользоваться.`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'KYC_PENDING': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `⏳ <b>Análise de Documentos em Andamento</b>\n\nOlá, <b>${fullName}</b>. Recebemos seus documentos e nossa equipe de conformidade já está analisando.\n\nAvisaremos você por aqui assim que a validação for concluída!`,
        'en-US': `⏳ <b>Document Review in Progress</b>\n\nHello, <b>${fullName}</b>. We received your documents and our compliance team is reviewing them.\n\nWe will notify you here as soon as verification is complete!`,
        es: `⏳ <b>Revisión de Documentos en Curso</b>\n\nHola, <b>${fullName}</b>. Recibimos tus documentos y nuestro equipo ya los está revisando.\n\n¡Te avisaremos por aquí en cuanto finalice la validación!`,
        fr: `⏳ <b>Vérification des Documents en Cours</b>\n\nBonjour <b>${fullName}</b>. Nous avons reçu vos documents et notre équipe les examine.\n\nNous vous préviendrons ici dès la validation terminée !`,
        de: `⏳ <b>Dokumentenprüfung läuft</b>\n\nHallo <b>${fullName}</b>. Wir haben Ihre Dokumente erhalten und prüfen sie gerade.\n\nWir benachrichtigen Sie hier, sobald die Prüfung abgeschlossen ist!`,
        it: `⏳ <b>Verifica Documenti in Corso</b>\n\nCiao <b>${fullName}</b>. Abbiamo ricevuto i tuoi documenti e il nostro team li sta verificando.\n\nTi avviseremo qui appena la verifica sarà completata!`,
        ru: `⏳ <b>Проверка документов</b>\n\nЗдравствуйте, <b>${fullName}</b>. Мы получили ваши документы, и наша команда уже их проверяет.\n\nМы сообщим вам здесь, как только проверка завершится!`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'KYC_RESET': {
      const m: Record<SupportedLang, string> = {
        'pt-BR': `🔄 <b>Verificação KYC liberada para reenvio</b>\n\nOlá, <b>${fullName}</b>! Sua verificação de identidade foi reiniciada para que você possa refazer o envio dos documentos.\n\nAbra o app da <b>KorePay</b> e conclua o KYC novamente.`,
        'en-US': `🔄 <b>KYC Verification Reset for Resubmission</b>\n\nHello, <b>${fullName}</b>! Your identity verification has been reset so you can resubmit your documents.\n\nOpen the <b>KorePay</b> app and complete KYC again.`,
        es: `🔄 <b>Verificación KYC habilitada para reenvío</b>\n\nHola, <b>${fullName}</b>. Tu verificación de identidad fue reiniciada para que puedas reenviar tus documentos.\n\nAbre la app de <b>KorePay</b> y completa el KYC nuevamente.`,
        fr: `🔄 <b>Vérification KYC réinitialisée</b>\n\nBonjour <b>${fullName}</b> ! Votre vérification d’identité a été réinitialisée afin que vous puissiez renvoyer vos documents.\n\nOuvrez <b>KorePay</b> et complétez le KYC à nouveau.`,
        de: `🔄 <b>KYC-Prüfung zurückgesetzt</b>\n\nHallo <b>${fullName}</b>! Ihre Identitätsprüfung wurde zurückgesetzt, damit Sie Ihre Dokumente erneut einreichen können.\n\nÖffnen Sie <b>KorePay</b> und führen Sie das KYC erneut durch.`,
        it: `🔄 <b>Verifica KYC ripristinata</b>\n\nCiao <b>${fullName}</b>! La tua verifica identità è stata ripristinata per consentirti di inviare nuovamente i documenti.\n\nApri <b>KorePay</b> e completa nuovamente il KYC.`,
        ru: `🔄 <b>Проверка KYC сброшена</b>\n\nЗдравствуйте, <b>${fullName}</b>! Проверка личности сброшена, чтобы вы могли повторно отправить документы.\n\nОткройте приложение <b>KorePay</b> и пройдите KYC заново.`
      };
      return m[lang] || m['pt-BR'];
    }

    case 'KYC_REJECTED': {
      const reason = data.reason || '';
      const m: Record<SupportedLang, string> = {
        'pt-BR': `❌ <b>Cartão Visa não aprovado</b>\n\n${reason || 'Não aprovado na análise interna de elegibilidade do cartão.'}\n\nSua conta e carteira USDT continuam liberadas normalmente.`,
        'en-US': `❌ <b>Visa Card Not Approved</b>\n\n${reason || 'Not approved during internal card eligibility review.'}\n\nYour account and USDT wallet remain active as usual.`,
        es: `❌ <b>Tarjeta Visa no aprobada</b>\n\n${reason || 'No aprobada en la revisión interna de elegibilidad.'}\n\nTu cuenta y billetera USDT siguen activas normalmente.`,
        fr: `❌ <b>Carte Visa non approuvée</b>\n\n${reason || 'Non approuvée lors de l’examen interne d’éligibilité.'}\n\nVotre compte et votre portefeuille USDT restent actifs.`,
        de: `❌ <b>Visa-Karte nicht genehmigt</b>\n\n${reason || 'Bei der internen Prüfung nicht genehmigt.'}\n\nIhr Konto und Ihre USDT-Wallet bleiben weiterhin aktiv.`,
        it: `❌ <b>Carta Visa non approvata</b>\n\n${reason || 'Non approvata nella verifica interna di idoneità.'}\n\nIl tuo account e il wallet USDT restano attivi normalmente.`,
        ru: `❌ <b>Карта Visa не одобрена</b>\n\n${reason || 'Заявка не одобрена при внутренней проверке.'}\n\nВаш аккаунт и USDT-кошелёк продолжают работать в обычном режиме.`
      };
      return m[lang] || m['pt-BR'];
    }

    default:
      return `📢 <b>KorePay</b>\n\n${JSON.stringify(data)}`;
  }
}

const FINANCIAL_EVENTS = new Set([
  'TRANSACTION_APPROVED',
  'TRANSACTION_DECLINED',
  'DEPOSIT_RECEIVED',
  'WITHDRAWAL_SENT'
]);

const SUPPORTED_BEACON_EVENTS = new Set([
  'KYC_APPROVED',
  'KYC_PENDING'
]);

/**
 * Dispara notificação transacional pelo Telegram Beacon Hub.
 * Para eventos financeiros, busca o saldo atualizado do usuário e envia via /api/public/send
 * garantindo a exibição de "Current balance (Saldo atual)" em toda movimentação.
 */
export async function sendTransactionalNotification(payload: EventPayload): Promise<boolean> {
  const cleanUserId = payload.userId ? String(payload.userId).trim().replace(/^user_/, '') : undefined;

  // 1. Resolve telegramId e fullName caso não estejam presentes
  if (!payload.telegramId && (cleanUserId || payload.email)) {
    const { telegramId, fullName } = await resolveUserTelegramId((cleanUserId || payload.email)!);
    if (telegramId) payload.telegramId = telegramId;
    if (!payload.data.fullName) payload.data.fullName = fullName;
  }

  // 1b. Resolve o saldo atual da conta para eventos financeiros
  if (FINANCIAL_EVENTS.has(payload.event) && payload.data.currentBalance === undefined && (cleanUserId || payload.email)) {
    try {
      const bal = await getUserBalance((cleanUserId || payload.email)!);
      if (bal && typeof bal.available === 'number' && !Number.isNaN(bal.available)) {
        payload.data.currentBalance = bal.available;
      }
    } catch (err: any) {
      console.warn('[Telegram Beacon] Falha ao consultar saldo atual:', err?.message);
    }
  }

  // Se não temos o ID numérico do Telegram do usuário, não há como enviar via direct message
  if (!payload.telegramId) {
    console.warn(`[Telegram Beacon] Usuário ${cleanUserId || payload.email} não possui telegram_id sincronizado.`);
    return false;
  }

  const beaconUrl = getBeaconApiUrl();
  const beaconKey = getBeaconApiKey();
  const userPrefs = cleanUserId ? await getUserPrefs(cleanUserId).catch(() => ({ lang: 'pt-BR' as SupportedLang, avatarDataUrl: null })) : { lang: 'pt-BR' as SupportedLang, avatarDataUrl: null };
  const htmlText = renderTemplateHtml(payload, userPrefs.lang);

  // Tentativa 1: Endpoint de Eventos (/api/public/events) somente para pt-BR (demais idiomas usam nosso template nativo 7 idiomas via /send)
  if (SUPPORTED_BEACON_EVENTS.has(payload.event) && userPrefs.lang === 'pt-BR') {
    try {
      // O schema Zod do Beacon exige código ISO de 3 letras maiúsculas (ex: USD ou BRL)
      const rawCurrency = String(payload.data.currency || 'USD').toUpperCase();
      const isoCurrency = /^[A-Z]{3}$/.test(rawCurrency) ? rawCurrency : 'USD';

      const eventRequestBody: Record<string, any> = {
        eventType: payload.event,
        telegramId: payload.telegramId,
        language: userPrefs.lang,
        ...(cleanUserId ? { userId: cleanUserId.slice(0, 128) } : {}),
        ...(payload.email && payload.email.includes('@') ? { email: String(payload.email).slice(0, 254) } : {}),
        ...(payload.data.amount !== undefined ? { amount: String(payload.data.amount) } : {}),
        currency: isoCurrency,
        ...(payload.data.merchant ? { merchant: String(payload.data.merchant).slice(0, 200) } : {}),
        ...(payload.data.txHash ? { txHash: String(payload.data.txHash).slice(0, 256) } : {}),
        ...(payload.data.transactionId ? { transactionId: String(payload.data.transactionId).slice(0, 128) } : {}),
        ...(payload.data.reason ? { reason: String(payload.data.reason).slice(0, 200) } : {}),
      };

      const res = await fetch(`${beaconUrl}/api/public/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${beaconKey}`,
        },
        body: JSON.stringify(eventRequestBody),
      });

      // Status 200 confirma envio efetivo pelo Telegram ({ status: "sent" }); 202 significa apenas pendente
      if (res.status === 200) {
        const body = await res.json().catch(() => ({}));
        if (!body.status || body.status === 'sent') {
          console.log(`[Telegram Beacon] Evento ${payload.event} entregue com sucesso via /events para telegram_id=${payload.telegramId}!`);
          return true;
        }
      } else {
        const errTxt = await res.text().catch(() => '');
        console.warn(`[Telegram Beacon] /events retornou ${res.status}: ${errTxt.slice(0, 200)}. Tentando /send...`);
      }
    } catch (err: any) {
      console.warn('[Telegram Beacon] Exceção em /events, usando fallback /send:', err?.message);
    }
  }

  // Tentativa 2: Endpoint de Mensagem Direta (/api/public/send)
  try {
    const sendRes = await fetch(`${beaconUrl}/api/public/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${beaconKey}`,
      },
      body: JSON.stringify({
        target: [payload.telegramId],
        kind: 'text',
        text: htmlText,
        parse_mode: 'HTML',
      }),
    });

    if (sendRes.ok) {
      const sendData = await sendRes.json().catch(() => ({ sent: 1 }));
      if (sendData.sent > 0 || !Array.isArray(sendData.results)) {
        console.log(`[Telegram Beacon] Notificação ${payload.event} enviada com sucesso via /send para telegram_id=${payload.telegramId}!`);
        return true;
      }
      console.warn('[Telegram Beacon] /send respondeu 200 mas sent=0:', JSON.stringify(sendData));
    } else {
      console.warn('[Telegram Beacon] Erro na resposta /send:', sendRes.status, await sendRes.text());
    }
  } catch (err: any) {
    console.error('[Telegram Beacon] Falha de conexão com beacon:', err.message);
  }

  return false;
}

// -----------------------------------------------------------------------------
// Helpers de Conveniência para o Backend
// -----------------------------------------------------------------------------

export async function notifyPurchaseApproved(userIdOrEmail: string, amount: number, merchant: string, txHash?: string, currentBalance?: number) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'TRANSACTION_APPROVED',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      merchant,
      txHash,
      transactionId: txHash,
      ...(currentBalance !== undefined ? { currentBalance } : {})
    }
  });
}

export async function notifyPurchaseDeclined(userIdOrEmail: string, amount: number, merchant: string, reason?: string, transactionId?: string, currentBalance?: number) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'TRANSACTION_DECLINED',
    data: {
      amount: amount.toFixed(2),
      currency: 'USDT',
      merchant,
      reason,
      transactionId,
      ...(currentBalance !== undefined ? { currentBalance } : {})
    }
  });
}

export async function notifyKycApproved(userIdOrEmail: string) {
  const [tgRes] = await Promise.all([
    sendTransactionalNotification({
      userId: userIdOrEmail,
      event: 'KYC_APPROVED',
      data: {}
    }),
    import('./_email-notifier.js')
      .then(m => m.sendCardActiveEmail(userIdOrEmail, { mode: 'approved' }))
      .catch(() => false)
  ]);
  return tgRes;
}

export async function notifyCardIssued(userIdOrEmail: string, last4?: string, displayName?: string) {
  const [tgRes] = await Promise.all([
    sendTransactionalNotification({
      userId: userIdOrEmail,
      event: 'CARD_ISSUED',
      data: {
        last4,
        displayName
      }
    }),
    import('./_email-notifier.js')
      .then(m => m.sendCardActiveEmail(userIdOrEmail, { last4, displayName, mode: 'issued' }))
      .catch(() => false)
  ]);
  return tgRes;
}

export async function notifyKycPending(userIdOrEmail: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'KYC_PENDING',
    data: {}
  });
}

export async function notifyKycReset(userIdOrEmail: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'KYC_RESET',
    data: {}
  });
}

export async function notifyCardRejected(userIdOrEmail: string, reason?: string) {
  return sendTransactionalNotification({
    userId: userIdOrEmail,
    event: 'KYC_REJECTED',
    data: {
      reason: reason || 'Não aprovado na análise interna de elegibilidade do cartão. Sua conta e carteira USDT continuam liberadas normalmente.'
    }
  });
}

export async function notifyDepositReceived(userIdOrEmail: string, amount: number, txHash?: string, network = 'Solana (SPL)') {
  const explorerUrl = txHash 
    ? (network.toUpperCase().includes('TRON') || network.toUpperCase().includes('TRC')
        ? `https://tronscan.org/#/transaction/${txHash}`
        : `https://solscan.io/tx/${txHash}`)
    : undefined;

  // Dispara notificação por e-mail em paralelo (somente se o usuário ativou alertas de dinheiro recebido/enviado)
  const balPromise = getUserBalance(userIdOrEmail).then(b => b.available).catch(() => undefined);
  const emailPromise = balPromise.then(balanceAfter =>
    import('./_email-notifier.js')
      .then(m => m.sendTransferEmailNotification(userIdOrEmail, { kind: 'received', amount, network, txHash, balanceAfter }))
      .catch(() => false)
  );

  const [tgRes] = await Promise.all([
    sendTransactionalNotification({
      userId: userIdOrEmail,
      event: 'DEPOSIT_RECEIVED',
      data: {
        amount: amount.toFixed(2),
        currency: 'USDT',
        network,
        txHash,
        transactionId: txHash,
        explorerUrl
      }
    }),
    emailPromise
  ]);

  return tgRes;
}

export async function notifyWithdrawal(userIdOrEmail: string, amount: number, txHash?: string, network = 'Solana (SPL)') {
  const explorerUrl = txHash 
    ? (network.toUpperCase().includes('TRON') || network.toUpperCase().includes('TRC')
        ? `https://tronscan.org/#/transaction/${txHash}`
        : `https://solscan.io/tx/${txHash}`)
    : undefined;

  // Dispara notificação por e-mail em paralelo (somente se o usuário ativou alertas de dinheiro recebido/enviado)
  const balPromise = getUserBalance(userIdOrEmail).then(b => b.available).catch(() => undefined);
  const emailPromise = balPromise.then(balanceAfter =>
    import('./_email-notifier.js')
      .then(m => m.sendTransferEmailNotification(userIdOrEmail, { kind: 'sent', amount, network, txHash, balanceAfter }))
      .catch(() => false)
  );

  const [tgRes] = await Promise.all([
    sendTransactionalNotification({
      userId: userIdOrEmail,
      event: 'WITHDRAWAL_SENT',
      data: {
        amount: amount.toFixed(2),
        currency: 'USDT',
        network,
        txHash,
        transactionId: txHash,
        explorerUrl
      }
    }),
    emailPromise
  ]);

  return tgRes;
}

/**
 * Envia alerta operacional urgente diretamente para os Telegrams de administradores
 * (ex.: recusa por colateral insuficiente na Rain/Base ou gás crítico).
 */
export async function notifyAdminUrgentAlert(title: string, detailsHtml: string): Promise<boolean> {
  const rawIds = process.env.ADMIN_TELEGRAM_IDS || '8382437145';
  const adminIds = rawIds
    .split(',')
    .map(s => Number(s.trim()))
    .filter(n => Number.isFinite(n) && n > 0);

  if (adminIds.length === 0) return false;

  const beaconUrl = getBeaconApiUrl();
  const beaconKey = getBeaconApiKey();
  const text = `🚨 <b>${escapeHtml(title)}</b>\n\n${detailsHtml}`;

  try {
    const sendRes = await fetch(`${beaconUrl}/api/public/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${beaconKey}`,
      },
      body: JSON.stringify({
        target: adminIds,
        kind: 'text',
        text,
        parse_mode: 'HTML',
      }),
    });
    if (sendRes.ok) {
      console.log(`[Telegram Beacon] Alerta urgente admin enviado para ${adminIds.join(',')}.`);
      return true;
    }
    console.warn('[Telegram Beacon] Falha ao enviar alerta urgente admin:', sendRes.status);
  } catch (err: any) {
    console.error('[Telegram Beacon] Exceção ao enviar alerta urgente admin:', err?.message);
  }
  return false;
}

const GAS_ALERT_LAST_SENT = new Map<string, number>();
const GAS_ALERT_COOLDOWN_MS = 30 * 60 * 1000;

export async function notifyAdminLowGasAlert(
  network: 'TRON' | 'Solana',
  balance: number,
  unit: 'TRX' | 'SOL',
  address: string,
  blocked: boolean,
  extraNote?: string
): Promise<boolean> {
  const key = `${network}_${blocked ? 'crit' : 'warn'}`;
  const now = Date.now();
  const last = GAS_ALERT_LAST_SENT.get(key) || 0;
  if (now - last < GAS_ALERT_COOLDOWN_MS) return false;
  GAS_ALERT_LAST_SENT.set(key, now);

  const title = blocked
    ? `Gás CRÍTICO na Tesouraria ${network} (sweeps/saques bloqueados)`
    : `Atenção: Gás baixo na Tesouraria ${network}`;
  const details =
    `Saldo atual: <b>${balance.toFixed(unit === 'SOL' ? 4 : 2)} ${unit}</b>\n` +
    `Carteira: <code>${escapeHtml(address)}</code>` +
    (extraNote ? `\nMotivo: ${escapeHtml(extraNote)}` : '') +
    `\n\nReabasteça em /admin → <b>Tesouraria → Abastecimento</b>.`;

  return notifyAdminUrgentAlert(title, details);
}
