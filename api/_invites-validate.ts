import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAllUsers } from './ledger-service.js';
import {
  getInviteRegistry,
  saveInviteRegistry,
  normalizeInviteCode,
  buildAllInviteCodes,
  resolveInviteCodeMatch
} from './_invites-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ valid: false, reason: 'METHOD_NOT_ALLOWED', message: 'Método não permitido. Use POST.' });
  }

  // D) Erro de Autenticação (HTTP 401)
  const expectedKey = (process.env.INVITE_API_KEY || process.env.CRON_SECRET || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
  const apiKeyHeader = String(req.headers['x-api-key'] || '').trim();
  const providedKey = bearerToken || apiKeyHeader;

  if (!expectedKey || !providedKey || providedKey !== expectedKey) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Chave de API inválida ou ausente.'
    });
  }

  const rawCode = String(req.body?.code || '').trim();
  const code = normalizeInviteCode(rawCode);
  const rawTelegramId = req.body?.telegramId;
  const telegramIdStr = rawTelegramId !== undefined && rawTelegramId !== null ? String(rawTelegramId).trim() : '';
  const telegramIdNum = /^\d+$/.test(telegramIdStr) ? Number(telegramIdStr) : telegramIdStr;
  const username = req.body?.username ? String(req.body.username).trim().replace(/^@/, '') : '';
  const firstName = req.body?.firstName ? String(req.body.firstName).trim() : '';
  const lastName = req.body?.lastName ? String(req.body.lastName).trim() : '';

  if (!code) {
    return res.status(400).json({
      valid: false,
      reason: 'CODE_NOT_FOUND',
      message: 'Código de convite não encontrado. Verifique o código e tente novamente.'
    });
  }
  if (!telegramIdStr) {
    return res.status(400).json({
      valid: false,
      reason: 'INVALID_PAYLOAD',
      message: 'telegramId é obrigatório.'
    });
  }

  try {
    const registry = await getInviteRegistry(true);

    // 1. Idempotência: se o mesmo telegramId já estiver ativado com qualquer código (ou este código), retorna valid: true sem consumir novo uso
    const existingActivation = registry.redemptions.find(
      (r) => String(r.telegramId) === telegramIdStr
    );
    if (existingActivation) {
      return res.status(200).json({
        valid: true,
        message: 'Código validado com sucesso! Acesso liberado.',
        code: existingActivation.code,
        data: {
          userId: existingActivation.id,
          telegramId: telegramIdNum,
          activatedAt: existingActivation.redeemedAt
        }
      });
    }

    // 2. Procura código cadastrado no registro (atual ou legado equivalente) ou códigos pessoais automáticos
    let matched = resolveInviteCodeMatch(registry.codes, code);

    if (!matched) {
      const allUsers = await getAllUsers().catch(() => []);
      const resolvedCodes = buildAllInviteCodes(registry, allUsers);
      const autoMatch = resolveInviteCodeMatch(resolvedCodes, code);
      if (autoMatch) {
        const { isAuto: _isAuto, ...persistable } = autoMatch;
        matched = persistable;
        registry.codes.unshift(matched);
      }
    }

    // B) Código Inválido ou Não Encontrado (HTTP 404)
    if (!matched) {
      return res.status(404).json({
        valid: false,
        reason: 'CODE_NOT_FOUND',
        message: 'Código de convite não encontrado. Verifique o código e tente novamente.'
      });
    }

    // C) Código Inativo ou Expirado (HTTP 422)
    const expiresAt = (matched as any).expiresAt ? new Date((matched as any).expiresAt).getTime() : null;
    if (!matched.active || (expiresAt && !Number.isNaN(expiresAt) && Date.now() > expiresAt)) {
      return res.status(422).json({
        valid: false,
        reason: 'CODE_EXPIRED',
        message: 'Este código de convite expirou ou já atingiu o limite máximo de utilizações.'
      });
    }

    // Checa limite de usos (uses_count < max_uses) considerando código atual e equivalentes legados
    const matchAllSet = new Set([
      normalizeInviteCode(matched.code),
      ...(matched.legacyCodes || []).map((lc) => normalizeInviteCode(lc))
    ]);
    const currentUses = registry.redemptions.filter(
      (r) => r.inviteId === matched!.id || matchAllSet.has(normalizeInviteCode(r.code))
    ).length;
    if (matched.maxUses !== null && matched.maxUses > 0 && currentUses >= matched.maxUses) {
      matched.active = false;
      await saveInviteRegistry(registry, 'system:usage_limit_reached').catch(() => {});
      return res.status(422).json({
        valid: false,
        reason: 'USAGE_LIMIT_REACHED',
        message: 'Este código de convite expirou ou já atingiu o limite máximo de utilizações.'
      });
    }

    // Registra o resgate e incrementa usos
    const activatedAt = new Date().toISOString();
    const redemption = {
      id: `usr_inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      code: matched.code,
      inviteId: matched.id,
      ownerUserId: matched.ownerUserId,
      ownerLabel: matched.ownerLabel,
      telegramId: telegramIdStr,
      username: username || undefined,
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      redeemedAt: activatedAt
    };

    registry.redemptions.unshift(redemption);
    const newUsesCount = currentUses + 1;
    if (matched.maxUses !== null && matched.maxUses > 0 && newUsesCount >= matched.maxUses) {
      matched.active = false;
    }

    await saveInviteRegistry(registry, `telegram_bot:${telegramIdStr}`);

    // A) Sucesso — Código Válido e Registrado (HTTP 200)
    return res.status(200).json({
      valid: true,
      message: 'Código validado com sucesso! Acesso liberado.',
      code: matched.code,
      data: {
        userId: redemption.id,
        telegramId: telegramIdNum,
        activatedAt
      }
    });
  } catch (err: any) {
    console.error('[/api/invites/validate error]:', err);
    return res.status(500).json({
      valid: false,
      reason: 'INTERNAL_ERROR',
      message: 'Erro interno ao validar código de convite.'
    });
  }
}
