import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { getAllUsers, getUserBalance, getUserTransactions } from './ledger-service.js';
import { getUserPrefs } from './_user-prefs-service.js';
import { deriveTronDepositAddress } from './tron-service.js';
import {
  getInviteRegistry,
  saveInviteRegistry,
  normalizeInviteCode,
  isShortAlphanumericCode,
  generateAlphaNum8Code,
  buildLegacyDefaultUserCode,
  buildDefaultUserCode
} from './_invites-service.js';

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function extractApiKey(req: VercelRequest): string {
  const headerKey = String(req.headers['x-api-key'] || '').trim();
  if (headerKey) return headerKey;
  const authHeader = String(req.headers['authorization'] || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return authHeader.replace(/^Bearer\s+/i, '').trim();
  }
  return '';
}

function isRealEmail(e?: string): boolean {
  if (!e) return false;
  const clean = e.trim().toLowerCase();
  if (!clean.includes('@')) return false;
  if (
    clean.endsWith('@korepay.com') ||
    clean.endsWith('@shiftpay.com') ||
    clean.startsWith('didprivy') ||
    clean.startsWith('did:privy:')
  ) {
    return false;
  }
  return true;
}

function buildKycHumanSummary(rainStatusRaw: string, korepayApprovalRaw: string, hasActiveCard: boolean): string {
  const rain = String(rainStatusRaw || 'PENDING').toUpperCase().trim();
  const kp = String(korepayApprovalRaw || '').toUpperCase().trim();

  if (hasActiveCard) {
    return 'KYC aprovado pela Rain e pela KorePay. Cartão Visa já emitido e ativo.';
  }
  if (kp === 'REJECTED') {
    return 'Identidade verificada, porém emissão do Cartão Visa recusada na revisão interna da KorePay. Conta e carteira USDT continuam liberadas.';
  }
  if (rain === 'APPROVED' && kp === 'APPROVED') {
    return 'KYC aprovado pela Rain e liberado pela KorePay. Pronto para emissão do Cartão Visa.';
  }
  if (rain === 'APPROVED' && kp !== 'APPROVED') {
    return 'Identidade já verificada pela Rain; cadastro está na fila de aprovação final manual da equipe KorePay para liberar o Cartão Visa.';
  }
  if (['REJECTED', 'DENIED', 'CANCELED', 'CANCELLED'].includes(rain)) {
    return 'Verificação de identidade (KYC) recusada pelo emissor. Necessário revisar documento/selfie ou acionar revisão humana.';
  }
  if (['IN_REVIEW', 'INREVIEW', 'MANUAL_REVIEW', 'MANUALREVIEW', 'SUBMITTED'].includes(rain)) {
    return 'Documentos enviados e em análise pelo emissor. Assim que concluir, entra na fila final da KorePay automaticamente.';
  }
  return 'KYC ainda pendente ou não concluído pelo usuário.';
}

export async function supportUserContextHandler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-API-Key, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  const modeParam = String(req.query.mode || '').trim();
  if (req.method !== 'GET' && !(req.method === 'POST' && ['restore-user', 'update-username', 'migrate-invite-codes'].includes(modeParam))) {
    return res.status(405).json({ error: 'Método não permitido. Use GET.' });
  }

  const expectedKey = String(process.env.SUPPORT_API_KEY || '').trim();
  if (!expectedKey) {
    return res.status(503).json({ error: 'SUPPORT_API_KEY não configurada no servidor.' });
  }

  const providedKey = extractApiKey(req);
  if (!providedKey || !timingSafeEqualStr(providedKey, expectedKey)) {
    return res.status(401).json({ error: 'API Key inválida ou ausente. Envie no header X-API-Key ou Authorization: Bearer <KEY>.' });
  }

  const telegramId = String(req.query.telegramId || '').trim();
  const telegramUsername = String(req.query.telegramUsername || '').trim().replace(/^@/, '').toLowerCase();
  const username = String(req.query.username || '').trim().replace(/^@/, '').toLowerCase();
  const email = String(req.query.email || '').trim().toLowerCase();
  const userId = String(req.query.userId || '').trim();
  const rainUserIdParam = String(req.query.rainUserId || '').trim();
  const genericQuery = String(req.query.query || req.query.q || '').trim();
  const limitRaw = Number(req.query.limit || 25);
  const txLimit = Math.max(5, Math.min(100, Number.isFinite(limitRaw) ? limitRaw : 25));

  const mode = String(req.query.mode || '').trim();
  if (mode === 'restore-user' && req.method === 'POST') {
    const sbUrl = process.env.SUPABASE_URL || '';
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
    const rainApiUrl = process.env.RAIN_API_URL || '';
    const rainApiKey = process.env.RAIN_API_KEY || '';
    const restoreId = String(req.body?.userId || '').trim();
    const restoreEmail = String(req.body?.email || '').trim().toLowerCase();
    const restoreRainId = String(req.body?.rainUserId || '').trim();
    const inviteCode = String(req.body?.inviteCode || '').trim();
    const resetKyc = req.body?.resetKyc === true;
    const blockedKycEmail = String(req.body?.blockedKycEmail || '').trim().toLowerCase();
    if (!restoreId || !restoreEmail || !sbUrl || !sbKey) {
      return res.status(400).json({ error: 'userId e email são obrigatórios.' });
    }
    try {
      let rainData: any = null;
      if (!resetKyc && restoreRainId && rainApiUrl && rainApiKey) {
        const r = await fetch(`${rainApiUrl}/issuing/users/${encodeURIComponent(restoreRainId)}`, {
          headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(5000)
        });
        if (r.ok) rainData = await r.json();
      }
      const firstName = String(rainData?.firstName || req.body?.firstName || '').trim();
      const lastName = String(rainData?.lastName || req.body?.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim() || undefined;
      const appSt = String(rainData?.applicationStatus || req.body?.kycStatus || 'PENDING').toLowerCase();
      const kycStatus = resetKyc
        ? 'PENDING'
        : appSt === 'approved'
          ? 'APPROVED'
          : ['denied', 'rejected', 'canceled', 'cancelled', 'locked'].includes(appSt)
            ? 'REJECTED'
            : 'PENDING';
      let tronAddr: string | undefined;
      try { tronAddr = deriveTronDepositAddress(restoreId).address; } catch {}

      const kycData: Record<string, any> = resetKyc
        ? {
            ...(firstName ? { firstName } : {}),
            ...(lastName ? { lastName } : {}),
            ...(fullName ? { fullName } : {}),
            ...(inviteCode ? { invite_code_used: inviteCode } : {}),
            ...(tronAddr ? { tron_deposit_address: tronAddr } : {}),
            allow_email_override: true,
            ...(blockedKycEmail ? { blocked_kyc_email: blockedKycEmail } : {}),
            kyc_reset_at: new Date().toISOString()
          }
        : {
            ...(firstName ? { firstName } : {}),
            ...(lastName ? { lastName } : {}),
            ...(fullName ? { fullName } : {}),
            email: restoreEmail,
            real_email: restoreEmail,
            ...(rainData?.phoneCountryCode ? { phoneCountryCode: String(rainData.phoneCountryCode) } : {}),
            ...(rainData?.phoneNumber ? { phoneNumber: String(rainData.phoneNumber) } : {}),
            ...(rainData?.address ? { address: rainData.address } : {}),
            ...(rainData?.applicationReason ? { rain_application_reason: rainData.applicationReason } : {}),
            ...(inviteCode ? { invite_code_used: inviteCode } : {}),
            ...(tronAddr ? { tron_deposit_address: tronAddr } : {}),
            restored_at: new Date().toISOString()
          };

      const insRes = await fetch(`${sbUrl}/rest/v1/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          Prefer: 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify({
          id: restoreId,
          email: restoreEmail,
          kyc_status: kycStatus,
          rain_user_id: resetKyc ? null : (restoreRainId || null),
          kyc_data: kycData
        })
      });
      const txt = await insRes.text();
      if (!insRes.ok) {
        return res.status(insRes.status).json({ error: `Falha ao restaurar no Supabase: ${txt}` });
      }
      let inserted: any = null;
      try { inserted = JSON.parse(txt); } catch { inserted = txt; }
      return res.status(200).json({ success: true, restored: inserted });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao restaurar usuário.' });
    }
  }
  if (mode === 'update-username' && req.method === 'POST') {
    const sbUrl = process.env.SUPABASE_URL || '';
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
    const targetId = String(req.body?.userId || '').trim();
    const rawNew = String(req.body?.username || '').trim().toLowerCase().replace(/^@+/, '');
    if (!targetId || !/^[a-zA-Z0-9_]{3,15}$/.test(rawNew)) {
      return res.status(400).json({ error: 'userId e username válido (3–15 caracteres alfanuméricos/underscore) são obrigatórios.' });
    }
    if (!sbUrl || !sbKey) {
      return res.status(503).json({ error: 'Supabase não configurado no servidor.' });
    }
    try {
      const headers = {
        'Content-Type': 'application/json',
        apikey: sbKey,
        Authorization: `Bearer ${sbKey}`
      };
      // Garante que o novo @username não pertence a outra conta
      const takenRes = await fetch(
        `${sbUrl}/rest/v1/users?kyc_data->>username=eq.${encodeURIComponent(rawNew)}&select=id`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (takenRes.ok) {
        const takenRows: any[] = await takenRes.json();
        if (takenRows.some((r) => r.id !== targetId)) {
          return res.status(409).json({ error: `O username @${rawNew} já está em uso por outro usuário.` });
        }
      }
      // Carrega o usuário alvo
      const userRes = await fetch(
        `${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetId)}&select=id,email,kyc_data&limit=1`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (!userRes.ok) {
        return res.status(userRes.status).json({ error: 'Erro ao consultar usuário no Supabase.' });
      }
      const rows: any[] = await userRes.json();
      if (!Array.isArray(rows) || rows.length === 0) {
        return res.status(404).json({ error: 'Usuário não encontrado.' });
      }
      const existingKyc = rows[0].kyc_data || {};
      const previousUsername = existingKyc.username || null;
      const patchRes = await fetch(
        `${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(targetId)}`,
        {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify({
            kyc_data: {
              ...existingKyc,
              username: rawNew
            }
          }),
          signal: AbortSignal.timeout(5000)
        }
      );
      if (!patchRes.ok) {
        const txt = await patchRes.text();
        return res.status(patchRes.status).json({ error: `Falha ao atualizar username: ${txt}` });
      }
      return res.status(200).json({
        success: true,
        userId: targetId,
        previousUsername,
        username: rawNew
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao atualizar username.' });
    }
  }
  if (mode === 'inspect-invites' && req.method === 'GET') {
    try {
      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);
      const lucasUser = (allUsers as any[]).find(
        (u) => u.id === 'did:privy:cmpfhz89i00ig0cjordg0oyl9' || String(u.username || '').toLowerCase() === 'lucas'
      );
      return res.status(200).json({
        success: true,
        codes: registry.codes,
        redemptionsCount: (registry.redemptions || []).length,
        lucasSummarySimulation: lucasUser
          ? {
              userId: lucasUser.id,
              autoCode: buildDefaultUserCode(lucasUser),
              matchedByOwnerId: (registry.codes || []).filter((c) => c.ownerUserId === lucasUser.id)
            }
          : null
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao inspecionar convites.' });
    }
  }
  if (mode === 'migrate-invite-codes' && req.method === 'POST') {
    const sbUrl = process.env.SUPABASE_URL || '';
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
    try {
      const [registry, allUsers] = await Promise.all([
        getInviteRegistry(true),
        getAllUsers().catch(() => [])
      ]);

      const usedFinalCodes = new Set<string>();
      for (const c of registry.codes || []) {
        const n = normalizeInviteCode(c.code);
        if (isShortAlphanumericCode(n)) usedFinalCodes.add(n);
      }

      const oldToNew = new Map<string, string>();
      const idToNew = new Map<string, string>();
      const ownerToNew = new Map<string, string>();
      const mappings: Array<{ ownerLabel: string; oldCode: string; newCode: string; referralsPreserved: number }> = [];

      const allocUnique8 = (seed: string) => {
        let attempt = 0;
        let cand = generateAlphaNum8Code(seed, attempt);
        while (usedFinalCodes.has(cand)) {
          attempt += 1;
          cand = generateAlphaNum8Code(seed, attempt);
        }
        usedFinalCodes.add(cand);
        return cand;
      };

      // 1. Converte todos os registros em registry.codes (preservando id, ownerUserId, maxUses, active, legacyCodes)
      const nextCodes = (registry.codes || []).map((c) => {
        const curNorm = normalizeInviteCode(c.code);
        // Tombstones de códigos deletados sem uso ficam intactos
        if (c.active === false && c.maxUses === 0 && curNorm.startsWith('DISABLED-')) {
          return c;
        }
        const newCode = isShortAlphanumericCode(curNorm)
          ? curNorm
          : allocUnique8(c.ownerUserId || c.id || curNorm);

        const legacySet = new Set<string>((c.legacyCodes || []).map((lc) => normalizeInviteCode(lc)).filter(Boolean));
        if (curNorm && curNorm !== newCode) {
          legacySet.add(curNorm);
          oldToNew.set(curNorm, newCode);
        }
        for (const lc of legacySet) oldToNew.set(lc, newCode);
        idToNew.set(c.id, newCode);
        if (c.ownerUserId) ownerToNew.set(c.ownerUserId, newCode);

        return {
          ...c,
          code: newCode,
          ...(legacySet.size > 0 ? { legacyCodes: Array.from(legacySet) } : {}),
          updatedAt: new Date().toISOString()
        };
      });

      const savedOwners = new Set(nextCodes.map((c) => c.ownerUserId).filter(Boolean));

      // 2. Garante equivalência para códigos automáticos antigos (KORE-*) de usuários que já tiveram indicações
      for (const u of allUsers as any[]) {
        if (!u?.id) continue;
        const legacyAuto = normalizeInviteCode(buildLegacyDefaultUserCode(u));
        if (savedOwners.has(u.id)) {
          const existingOwnerCode = ownerToNew.get(u.id);
          if (existingOwnerCode && legacyAuto && legacyAuto !== existingOwnerCode) {
            oldToNew.set(legacyAuto, existingOwnerCode);
          }
          continue;
        }
        const hasRedemptionForLegacy = (registry.redemptions || []).some(
          (r) => r.ownerUserId === u.id || normalizeInviteCode(r.code) === legacyAuto
        );
        let attempt = 0;
        let newUserCode = buildDefaultUserCode(u, attempt);
        while (usedFinalCodes.has(newUserCode)) {
          attempt += 1;
          newUserCode = buildDefaultUserCode(u, attempt);
        }
        usedFinalCodes.add(newUserCode);
        if (legacyAuto && legacyAuto !== newUserCode) {
          oldToNew.set(legacyAuto, newUserCode);
        }
        ownerToNew.set(u.id, newUserCode);

        if (hasRedemptionForLegacy) {
          const recId = `inv_user_${u.id}`;
          idToNew.set(recId, newUserCode);
          nextCodes.push({
            id: recId,
            code: newUserCode,
            legacyCodes: legacyAuto && legacyAuto !== newUserCode ? [legacyAuto] : undefined,
            ownerUserId: u.id,
            ownerLabel: u.full_name || (u.username ? `@${u.username}` : u.email || u.id),
            maxUses: null,
            active: true,
            notes: 'Código pessoal migrado (equivalência preservada)',
            createdAt: u.created_at || new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
          savedOwners.add(u.id);
        }
      }

      // 3. Atualiza redemptions sem apagar nenhuma, trocando o código para o novo equivalente e preservando legacyCode
      const nextRedemptions = (registry.redemptions || []).map((r) => {
        const curCode = normalizeInviteCode(r.code);
        const mapped =
          (r.inviteId ? idToNew.get(r.inviteId) : undefined) ||
          oldToNew.get(curCode) ||
          (r.ownerUserId ? ownerToNew.get(r.ownerUserId) : undefined) ||
          curCode;
        if (mapped && mapped !== curCode) {
          return {
            ...r,
            code: mapped,
            legacyCode: r.legacyCode || r.code
          };
        }
        return r;
      });

      for (const c of nextCodes) {
        if (c.active === false && c.maxUses === 0) continue;
        const count = nextRedemptions.filter(
          (r) => r.inviteId === c.id || normalizeInviteCode(r.code) === normalizeInviteCode(c.code)
        ).length;
        const oldLabel = (c.legacyCodes && c.legacyCodes[0]) || c.code;
        if (count > 0 || (c.legacyCodes && c.legacyCodes.length > 0)) {
          mappings.push({
            ownerLabel: c.ownerLabel,
            oldCode: oldLabel,
            newCode: c.code,
            referralsPreserved: count
          });
        }
      }

      await saveInviteRegistry(
        {
          ...registry,
          codes: nextCodes,
          redemptions: nextRedemptions
        },
        'system:migrate-invite-codes-v2'
      );

      // 4. Atualiza invite_code_used em kyc_data dos usuários indicados mantendo trilha legacy_invite_code_used
      let usersUpdated = 0;
      if (sbUrl && sbKey) {
        const headers = {
          'Content-Type': 'application/json',
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`
        };
        for (const u of allUsers as any[]) {
          const usedRaw = u?.kyc_data?.invite_code_used;
          if (!usedRaw) continue;
          const usedNorm = normalizeInviteCode(usedRaw);
          const mappedNew = oldToNew.get(usedNorm);
          if (mappedNew && mappedNew !== usedNorm) {
            const nextKyc = {
              ...(u.kyc_data || {}),
              invite_code_used: mappedNew,
              legacy_invite_code_used: u.kyc_data?.legacy_invite_code_used || usedRaw
            };
            const pr = await fetch(`${sbUrl}/rest/v1/users?id=eq.${encodeURIComponent(u.id)}`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ kyc_data: nextKyc }),
              signal: AbortSignal.timeout(5000)
            }).catch(() => null);
            if (pr?.ok) usersUpdated += 1;
          }
        }
      }

      return res.status(200).json({
        success: true,
        codesCount: nextCodes.length,
        redemptionsPreserved: nextRedemptions.length,
        usersUpdated,
        mappings
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao migrar códigos de convite.' });
    }
  }
  if (mode === 'inspect-rain-user') {
    const targetRainId = rainUserIdParam || genericQuery;
    const targetEmail = email;
    const rainApiUrl = process.env.RAIN_API_URL || '';
    const rainApiKey = process.env.RAIN_API_KEY || '';
    try {
      const [allUsers, rainUser, rainApp, rainByEmail] = await Promise.all([
        getAllUsers().catch(() => []),
        targetRainId && rainApiUrl && rainApiKey
          ? fetch(`${rainApiUrl}/issuing/users/${encodeURIComponent(targetRainId)}`, {
              headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
              signal: AbortSignal.timeout(5000)
            }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) })).catch((e) => ({ error: e.message }))
          : null,
        targetRainId && rainApiUrl && rainApiKey
          ? fetch(`${rainApiUrl}/issuing/applications/user/${encodeURIComponent(targetRainId)}`, {
              headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
              signal: AbortSignal.timeout(5000)
            }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) })).catch((e) => ({ error: e.message }))
          : null,
        targetEmail && rainApiUrl && rainApiKey
          ? fetch(`${rainApiUrl}/issuing/users?email=${encodeURIComponent(targetEmail)}`, {
              headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
              signal: AbortSignal.timeout(5000)
            }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null) })).catch((e) => ({ error: e.message }))
          : null
      ]);

      const sbMatches = (allUsers || []).filter((u: any) => {
        const kd = u.kyc_data || {};
        const blob = JSON.stringify({ id: u.id, email: u.email, full_name: u.full_name, rain_user_id: u.rain_user_id, kd }).toLowerCase();
        if (targetRainId && String(u.rain_user_id || '').toLowerCase() === targetRainId.toLowerCase()) return true;
        if (targetEmail && blob.includes(targetEmail)) return true;
        return false;
      }).map((u: any) => ({
        id: u.id,
        email: u.email,
        full_name: u.full_name,
        username: u.username,
        kyc_status: u.kyc_status,
        rain_user_id: u.rain_user_id,
        created_at: u.created_at,
        kyc_data: {
          fullName: u.kyc_data?.fullName,
          email: u.kyc_data?.email,
          real_email: u.kyc_data?.real_email,
          phoneCountryCode: u.kyc_data?.phoneCountryCode,
          phoneNumber: u.kyc_data?.phoneNumber,
          birthDate: u.kyc_data?.birthDate,
          address: u.kyc_data?.address,
          telegram_id: u.kyc_data?.telegram_id,
          telegram_username: u.kyc_data?.telegram_username,
          rain_application_reason: u.kyc_data?.rain_application_reason
        }
      }));

      return res.status(200).json({ sbMatches, rainUser, rainApp, rainByEmail });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao inspecionar Rain user.' });
    }
  }
  if (mode === 'find-orphans') {
    const sbUrl = process.env.SUPABASE_URL || '';
    const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
    try {
      const [allUsers, prefsRes, regRes, legsRes] = await Promise.all([
        getAllUsers().catch(() => []),
        fetch(`${sbUrl}/rest/v1/journal_entries?description=like.${encodeURIComponent('[USER_PREFS_JSON:%')}&order=timestamp.desc&limit=500&select=description,timestamp`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
          signal: AbortSignal.timeout(5000)
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`${sbUrl}/rest/v1/journal_entries?description=like.${encodeURIComponent('[INVITES_REGISTRY_JSON]%')}&order=timestamp.desc&limit=1&select=description,timestamp`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
          signal: AbortSignal.timeout(5000)
        }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`${sbUrl}/rest/v1/ledger_legs?account_id=like.user_did%25&select=account_id,book,amount&limit=2000`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
          signal: AbortSignal.timeout(5000)
        }).then((r) => (r.ok ? r.json() : [])).catch(() => [])
      ]);

      const activeIds = new Set((allUsers || []).map((u: any) => String(u.id)));
      const activeTgIds = new Set((allUsers || []).map((u: any) => String(u?.kyc_data?.telegram_id || '')).filter(Boolean));

      const orphanPrefs: any[] = [];
      const seenPrefIds = new Set<string>();
      for (const row of Array.isArray(prefsRes) ? prefsRes : []) {
        const desc = String(row.description || '');
        const m = desc.match(/^\[USER_PREFS_JSON:([^\]]+)\](.*)$/);
        if (!m) continue;
        const uid = m[1];
        if (seenPrefIds.has(uid)) continue;
        seenPrefIds.add(uid);
        if (!activeIds.has(uid)) {
          let parsed: any = {};
          try { parsed = JSON.parse(m[2]); } catch {}
          orphanPrefs.push({
            userId: uid,
            timestamp: row.timestamp,
            email2faEmail: parsed?.securityPrefs?.email2faEmail || null,
            lang: parsed?.lang || null
          });
        }
      }

      const orphanLedgerIds = Array.from(
        new Set(
          (Array.isArray(legsRes) ? legsRes : [])
            .map((l: any) => String(l.account_id || '').replace(/^user_/, ''))
            .filter((uid: string) => uid && !activeIds.has(uid))
        )
      );

      let orphanRedemptions: any[] = [];
      if (Array.isArray(regRes) && regRes.length > 0) {
        try {
          const parsed = JSON.parse(String(regRes[0].description || '').slice('[INVITES_REGISTRY_JSON]'.length));
          const reds = Array.isArray(parsed?.redemptions) ? parsed.redemptions : [];
          orphanRedemptions = reds.filter((r: any) => !activeTgIds.has(String(r.telegramId || ''))).slice(-25);
        } catch {}
      }

      return res.status(200).json({
        activeUsersCount: activeIds.size,
        orphanPrefs,
        orphanLedgerIds,
        orphanRedemptions
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao buscar órfãos.' });
    }
  }
  if (mode === 'zero-balance-cardholders') {
    try {
      const allUsers = await getAllUsers();
      const rainApiUrl = process.env.RAIN_API_URL || '';
      const rainApiKey = process.env.RAIN_API_KEY || '';
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

      const rainUsers = allUsers.filter((u: any) => u.rain_user_id && uuidRegex.test(String(u.rain_user_id)));
      const matches: any[] = [];

      const BATCH = 10;
      for (let i = 0; i < rainUsers.length; i += BATCH) {
        const slice = rainUsers.slice(i, i + BATCH);
        const results = await Promise.all(
          slice.map(async (u: any) => {
            try {
              const [cRes, bal] = await Promise.all([
                fetch(`${rainApiUrl}/issuing/cards?userId=${encodeURIComponent(String(u.rain_user_id))}`, {
                  headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
                  signal: AbortSignal.timeout(5000)
                }).then((r) => (r.ok ? r.json() : [])).catch(() => []),
                getUserBalance(String(u.id)).catch(() => ({ available: 0, card_pending: 0, card_posted: 0, fees: 0, due: 0 }))
              ]);
              const cList: any[] = Array.isArray(cRes) ? cRes : (cRes?.cards || cRes?.data || []);
              const activeCard = cList.find((c: any) => String(c?.status || '').toLowerCase() === 'active');
              if (!activeCard) return null;

              const avail = Number((bal as any)?.available || 0);
              const hold = Number((bal as any)?.card_pending || 0);
              const due = Number((bal as any)?.due || 0);
              const posted = Number((bal as any)?.card_posted || 0);
              if (avail > 0.01 || hold > 0.01 || due > 0.01 || posted > 0.01) return null;

              const kd = u.kyc_data || {};
              const tidRaw = kd.telegram_id ?? kd.telegramId ?? u.telegram_id;
              const tidNum = Number(tidRaw);
              return {
                userId: String(u.id),
                fullName: u.full_name || kd.fullName || kd.name || 'Sem nome',
                username: u.username || kd.username || null,
                email: isRealEmail(kd.real_email) ? kd.real_email : (isRealEmail(u.email) ? u.email : null),
                telegramId: Number.isFinite(tidNum) && tidNum > 0 ? tidNum : null,
                telegramUsername: kd.telegram_username || null,
                cardLast4: activeCard.last4 || null,
                cardCreatedAt: activeCard.createdAt || null,
                availableUsdt: avail,
                totalCreditedDueUsdt: due
              };
            } catch {
              return null;
            }
          })
        );
        for (const r of results) if (r) matches.push(r);
      }

      // Deduplicate by telegramId if any
      const seenTid = new Set<number>();
      const withTelegram: any[] = [];
      const withoutTelegram: any[] = [];
      for (const m of matches) {
        if (m.telegramId) {
          if (!seenTid.has(m.telegramId)) {
            seenTid.add(m.telegramId);
            withTelegram.push(m);
          }
        } else {
          withoutTelegram.push(m);
        }
      }

      return res.status(200).json({
        totalActiveZeroNeverDeposited: matches.length,
        withTelegramCount: withTelegram.length,
        withoutTelegramCount: withoutTelegram.length,
        withTelegram,
        withoutTelegram
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao listar cartões sem depósito.' });
    }
  }

  if (mode === 'recent-blocked-mcc') {
    try {
      const sinceIso = String(req.query.since || '2026-11-30T00:00:00Z');
      const sinceMs = new Date(sinceIso).getTime();
      const rainApiUrl = process.env.RAIN_API_URL || '';
      const rainApiKey = process.env.RAIN_API_KEY || '';
      const [allUsers, txRes] = await Promise.all([
        getAllUsers(),
        fetch(`${rainApiUrl}/issuing/transactions?limit=100`, {
          headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
          signal: AbortSignal.timeout(8000)
        }).then((r) => (r.ok ? r.json() : [])).catch(() => [])
      ]);

      const txList: any[] = Array.isArray(txRes) ? txRes : (txRes?.transactions || txRes?.data || []);
      const userByRainId = new Map<string, any>();
      for (const u of allUsers) {
        if (u.rain_user_id) userByRainId.set(String(u.rain_user_id), u);
      }

      const hits: any[] = [];
      for (const tx of txList) {
        const sp = tx?.spend || tx;
        const status = String(sp?.status || tx?.status || '').toLowerCase();
        const reason = String(sp?.declinedReason || tx?.declinedReason || sp?.reason || '').toLowerCase();
        const tsStr = sp?.authorizedAt || sp?.createdAt || tx?.createdAt || tx?.timestamp || '';
        const tsMs = tsStr ? new Date(tsStr).getTime() : 0;
        if (tsMs && tsMs < sinceMs) continue;
        if (status !== 'declined' && !reason) continue;
        if (!reason.includes('blocked_mcc') && !reason.includes('mcc') && !reason.includes('blocked_')) continue;

        const rainUid = String(sp?.userId || tx?.userId || '');
        const u = userByRainId.get(rainUid);
        const kd = u?.kyc_data || {};
        const tidNum = Number(kd.telegram_id ?? kd.telegramId ?? u?.telegram_id);
        const amountCents = typeof sp?.authorizedAmount === 'number'
          ? sp.authorizedAmount
          : (typeof sp?.amount === 'number' ? sp.amount : 0);

        hits.push({
          txId: tx?.id || sp?.id || null,
          timestamp: tsStr,
          amountUsd: Number((amountCents / 100).toFixed(2)),
          merchantName: String(sp?.merchantName || sp?.merchant?.name || '').trim(),
          mcc: sp?.merchantCategoryCode || sp?.mcc || null,
          declinedReason: sp?.declinedReason || tx?.declinedReason || sp?.reason || null,
          rainUserId: rainUid,
          userId: u ? String(u.id) : null,
          fullName: u?.full_name || kd.fullName || sp?.userFirstName || 'Sem nome',
          username: u?.username || kd.username || null,
          telegramId: Number.isFinite(tidNum) && tidNum > 0 ? tidNum : null,
          telegramUsername: kd.telegram_username || null
        });
      }

      return res.status(200).json({
        since: sinceIso,
        totalScanned: txList.length,
        hitsCount: hits.length,
        hits
      });
    } catch (err: any) {
      return res.status(500).json({ error: err?.message || 'Erro ao consultar recusas blocked_mcc.' });
    }
  }

  if (!telegramId && !telegramUsername && !username && !email && !userId && !genericQuery) {
    return res.status(400).json({
      error: 'Informe ao menos um identificador de busca na query string.',
      acceptedParams: ['telegramId', 'telegramUsername', 'username', 'email', 'userId', 'query']
    });
  }

  try {
    const allUsers = await getAllUsers();
    const qLower = genericQuery.replace(/^@/, '').toLowerCase();

    const candidates = allUsers.filter((u: any) => {
      const kd = u.kyc_data || {};
      const uId = String(u.id || '').trim();
      const uEmail = String(u.email || '').trim().toLowerCase();
      const uRealEmail = String(kd.real_email || kd.email || '').trim().toLowerCase();
      const uUsername = String(u.username || kd.username || '').replace(/^@/, '').trim().toLowerCase();
      const uTgId = String(kd.telegram_id || '').trim();
      const uTgUser = String(kd.telegram_username || '').replace(/^@/, '').trim().toLowerCase();

      if (userId && uId === userId) return true;
      if (telegramId && uTgId && uTgId === telegramId) return true;
      if (telegramUsername && uTgUser && uTgUser === telegramUsername) return true;
      if (username && uUsername && uUsername === username) return true;
      if (email && (uEmail === email || uRealEmail === email)) return true;
      if (qLower) {
        if (
          uId.toLowerCase() === qLower ||
          uTgId === genericQuery ||
          (uTgUser && uTgUser === qLower) ||
          (uUsername && uUsername === qLower) ||
          (uEmail && uEmail === qLower) ||
          (uRealEmail && uRealEmail === qLower)
        ) {
          return true;
        }
      }
      return false;
    });

    const scoreCandidate = (u: any): number => {
      const kd = u.kyc_data || {};
      let score = 0;
      const approval = String(kd.korepay_card_approval || '').toUpperCase();
      const kyc = String(u.kyc_status || '').toUpperCase();
      if (approval === 'REJECTED') score -= 100;
      if (approval === 'APPROVED') score += 60;
      if (kyc === 'APPROVED') score += 40;
      else if (kyc === 'REJECTED' || kyc === 'DENIED') score -= 40;
      if (isRealEmail(kd.real_email) || isRealEmail(kd.email) || isRealEmail(u.email)) score += 30;
      if (u.rain_user_id) score += 15;
      if (u.full_name && String(u.full_name).trim().includes(' ')) score += 10;
      return score;
    };

    candidates.sort((a: any, b: any) => {
      const diff = scoreCandidate(b) - scoreCandidate(a);
      if (diff !== 0) return diff;
      const ta = new Date(a.created_at || 0).getTime();
      const tb = new Date(b.created_at || 0).getTime();
      return tb - ta;
    });

    const matchedUser = candidates[0] || null;

    if (!matchedUser) {
      return res.status(404).json({
        found: false,
        error: 'Usuário não encontrado na KorePay com os critérios informados.'
      });
    }

    const kd = matchedUser.kyc_data || {};
    const resolvedId = String(matchedUser.id);
    const rainApiUrl = process.env.RAIN_API_URL || '';
    const rainApiKey = process.env.RAIN_API_KEY || '';

    const rainUid = matchedUser.rain_user_id;
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const hasValidRainUid = Boolean(rainApiUrl && rainApiKey && rainUid && uuidRegex.test(String(rainUid)));

    const [balance, rawTxs, prefs, cardsList, rainApp] = await Promise.all([
      getUserBalance(resolvedId).catch(() => ({ available: 0, card_pending: 0, card_posted: 0, fees: 0, due: 0 })),
      getUserTransactions(resolvedId).catch(() => []),
      getUserPrefs(resolvedId).catch(() => ({ lang: 'pt-BR' as const })),
      (async () => {
        if (!hasValidRainUid) return [];
        try {
          const r = await fetch(
            `${rainApiUrl}/issuing/cards?userId=${encodeURIComponent(String(rainUid))}`,
            {
              method: 'GET',
              headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
              signal: AbortSignal.timeout(5000)
            }
          );
          if (r.ok) {
            const j = await r.json();
            return Array.isArray(j) ? j : (j?.cards || j?.data || []);
          }
        } catch {}
        return [];
      })(),
      (async () => {
        if (!hasValidRainUid) return null;
        try {
          const r = await fetch(
            `${rainApiUrl}/issuing/applications/user/${encodeURIComponent(String(rainUid))}`,
            {
              method: 'GET',
              headers: { 'Api-Key': rainApiKey, Accept: 'application/json' },
              signal: AbortSignal.timeout(5000)
            }
          );
          if (r.ok) return await r.json();
        } catch {}
        return null;
      })()
    ]);

    const cleanTxs = (rawTxs || []).filter((t: any) => {
      const desc = String(t?.description || t?.rawDescription || '');
      return !/^\[[A-Z0-9_]+_JSON(?:[:\]])/.test(desc);
    });

    const normalizeTx = (t: any) => ({
      id: t.id,
      timestamp: typeof t.timestamp === 'number' ? new Date(t.timestamp).toISOString() : t.timestamp,
      kind: t.kind || null,
      status: t.status || null,
      impactUsd: Number(t.impact ?? 0),
      displayAmountUsd: Number(t.displayAmount ?? Math.abs(Number(t.impact ?? 0))),
      description: t.description || '',
      subtitle: t.subtitle || null,
      externalTxId: t.externalTxId || null,
      network: t.network || null,
      feeUsd: t.feeUsd ?? null,
      localAmount: t.localAmount ?? null,
      localCurrency: t.localCurrency ?? null,
      merchantCity: t.merchantCity || null,
      merchantCountry: t.merchantCountry || null,
      cardLast4: t.cardLast4 || null
    });

    const normalizedTxs = cleanTxs.map(normalizeTx);
    const deposits = normalizedTxs.filter((t) => t.kind === 'deposit' || (t.impactUsd > 0 && !String(t.kind || '').startsWith('card_')));
    const withdrawals = normalizedTxs.filter((t) => t.kind === 'withdraw');
    const cardPurchases = normalizedTxs.filter((t) => String(t.kind || '').startsWith('card_'));

    const totalDepositedUsdt = Number(deposits.reduce((acc, t) => acc + Math.max(0, t.impactUsd), 0).toFixed(2));
    const totalWithdrawnUsdt = Number(withdrawals.reduce((acc, t) => acc + Math.abs(t.impactUsd), 0).toFixed(2));
    const totalCardSpentUsdt = Number(
      cardPurchases
        .filter((t) => t.status !== 'DECLINED' && t.status !== 'REVERSED')
        .reduce((acc, t) => acc + Math.abs(t.impactUsd), 0)
        .toFixed(2)
    );

    const safeCards = (Array.isArray(cardsList) ? cardsList : []).map((c: any) => ({
      id: c.id,
      last4: c.last4 || null,
      status: c.status || 'unknown',
      type: c.type || 'virtual',
      spendingLimitUsd: c.limit?.amount != null
        ? Number(c.limit.amount) / 100
        : (c.limit_amount ? Number(c.limit_amount) / 100 : null),
      expirationMonth: c.expirationMonth ?? c.expiration_month ?? null,
      expirationYear: c.expirationYear ?? c.expiration_year ?? null,
      createdAt: c.createdAt || c.created_at || null
    }));

    const hasActiveCard = safeCards.some((c: any) => String(c.status || '').toLowerCase() === 'active');
    const realEmail = isRealEmail(kd.real_email)
      ? kd.real_email
      : isRealEmail(kd.email)
        ? kd.email
        : isRealEmail(matchedUser.email)
          ? matchedUser.email
          : null;

    let tronAddress: string | null = kd.tron_deposit_address || null;
    if (!tronAddress) {
      try {
        tronAddress = deriveTronDepositAddress(resolvedId).address;
      } catch {}
    }

    const sec = (prefs as any)?.securityPrefs || {};

    return res.status(200).json({
      found: true,
      generatedAt: new Date().toISOString(),
      profile: {
        userId: resolvedId,
        fullName: matchedUser.full_name || kd.fullName || kd.name || null,
        username: matchedUser.username || kd.username || null,
        email: realEmail,
        phoneNumber: kd.phoneNumber || kd.phone || null,
        telegramId: kd.telegram_id ? String(kd.telegram_id) : null,
        telegramUsername: kd.telegram_username || null,
        language: (prefs as any)?.lang || 'pt-BR',
        createdAt: matchedUser.created_at || null,
        agreementsAccepted: Boolean(kd.agreements_accepted?.acceptedAt || String(matchedUser.kyc_status || '').toUpperCase() === 'APPROVED'),
        agreementsAcceptedAt: kd.agreements_accepted?.acceptedAt || null
      },
      kyc: {
        rainKycStatus: String(matchedUser.kyc_status || 'PENDING').toUpperCase(),
        rainLiveApplicationStatus: (rainApp as any)?.applicationStatus || null,
        rainApplicationReason: (rainApp as any)?.applicationReason || null,
        hasPendingVerificationLink: Boolean((rainApp as any)?.applicationExternalVerificationLink?.url),
        korepayCardApproval: kd.korepay_card_approval || (hasActiveCard ? 'APPROVED' : 'PENDING'),
        rainUserId: matchedUser.rain_user_id || null,
        summary: (() => {
          const live = String((rainApp as any)?.applicationStatus || '').toLowerCase();
          if (live === 'needsverification') return 'Usuário preencheu os dados iniciais, mas ainda NÃO concluiu o envio de documento e selfie (verificação de identidade pendente na Rain/Sumsub).';
          if (live === 'needinformation' || live === 'needsinformation') return 'A Rain solicitou informações adicionais para concluir o KYC.';
          if (live === 'manualreview' || live === 'pending') return 'Documentos enviados; KYC está em análise pela emissora Rain.';
          if (live === 'denied' || live === 'canceled' || live === 'locked') return `KYC recusado/bloqueado pela emissora Rain (${live}).`;
          return buildKycHumanSummary(matchedUser.kyc_status, kd.korepay_card_approval, hasActiveCard);
        })()
      },
      balances: {
        availableUsdt: Number(((balance as any)?.available || 0).toFixed(2)),
        pendingHoldUsdt: Number(((balance as any)?.card_pending || 0).toFixed(2)),
        totalUsdt: Number((((balance as any)?.available || 0) + ((balance as any)?.card_pending || 0)).toFixed(2)),
        settledCardSpentUsdt: Number(((balance as any)?.card_posted || 0).toFixed(2)),
        feesPaidUsdt: Number(((balance as any)?.fees || 0).toFixed(2)),
        totalCreditedDueUsdt: Number(((balance as any)?.due || 0).toFixed(2))
      },
      depositAddresses: {
        solana: matchedUser.solana_address || kd.solana_deposit_address || null,
        tron: tronAddress
      },
      cards: safeCards,
      security: {
        biometricEnabled: Boolean(sec.biometricEnabled),
        hasPinConfigured: Boolean(sec.pinHash),
        requireBioOnOpen: Boolean(sec.requireBioOnOpen),
        requireBioForWithdraw: Boolean(sec.requireBioForWithdraw),
        requireBioForCard: Boolean(sec.requireBioForCard),
        quietHoursEnabled: Boolean(sec.quietHoursEnabled),
        quietHoursWindow: sec.quietHoursEnabled ? `${sec.quietStart || '22:00'}–${sec.quietEnd || '07:00'}` : null,
        maxPerTransferUsd: sec.maxPerTransferUsd ?? null,
        freezeWithdrawals: Boolean(sec.freezeWithdrawals),
        connectedDevicesCount: Array.isArray(sec.biometricDevices) ? sec.biometricDevices.length : 0
      },
      summaryStats: {
        totalDepositedUsdt,
        totalWithdrawnUsdt,
        totalCardSpentUsdt,
        transactionsCount: normalizedTxs.length,
        depositsCount: deposits.length,
        withdrawalsCount: withdrawals.length,
        cardPurchasesCount: cardPurchases.length
      },
      recentDeposits: deposits.slice(0, 15),
      recentWithdrawals: withdrawals.slice(0, 15),
      recentCardPurchases: cardPurchases.slice(0, 15),
      recentTransactions: normalizedTxs.slice(0, txLimit)
    });
  } catch (err: any) {
    console.error('[SupportContext] error:', err?.message || err);
    return res.status(500).json({ error: 'Erro interno ao consultar dados do usuário.' });
  }
}
