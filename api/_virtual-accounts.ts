export interface VirtualAccountEnv {
  supabaseUrl: string;
  supabaseKey: string;
  rainApiUrl: string;
  rainApiKey: string;
}

function getRainV1Base(rainApiUrl: string): string {
  return rainApiUrl.replace(/\/issuing\/?$/i, '').replace(/\/+$/, '');
}

async function resolveTargetRainUserId(
  userId: string,
  userRow: any,
  env: VirtualAccountEnv
): Promise<string> {
  const base = getRainV1Base(env.rainApiUrl);
  const isSandbox = base.includes('api-dev.rain.xyz');
  if (!isSandbox) return userRow.rain_user_id || '';

  const kycData = userRow.kyc_data || {};
  if (kycData.va_sandbox_user_id) {
    try {
      const checkRes = await fetch(`${base}/issuing/users/${encodeURIComponent(kycData.va_sandbox_user_id)}`, {
        headers: { 'Api-Key': env.rainApiKey },
      });
      if (checkRes.ok) {
        const existingUser = await checkRes.json().catch(() => null);
        if (
          existingUser?.id &&
          !existingUser.companyId &&
          String(existingUser.applicationStatus || '').toLowerCase() === 'approved'
        ) {
          return existingUser.id;
        }
      }
    } catch {
      // fall through to re-resolve a valid standalone consumer user
    }
  }

  // Fetch existing standalone approved sandbox consumer user (exclude corporate users with companyId)
  const listRes = await fetch(`${base}/issuing/users?limit=100`, {
    headers: { 'Api-Key': env.rainApiKey },
  });
  const listData = await listRes.json().catch(() => []);
  const standaloneApproved = Array.isArray(listData)
    ? listData.filter(
        (u: any) =>
          !u.companyId &&
          String(u.applicationStatus || '').toLowerCase() === 'approved'
      )
    : [];
  const approvedUser =
    standaloneApproved.find((u: any) => u.address?.line1 && u.address?.city) ||
    standaloneApproved[0] ||
    null;

  if (approvedUser?.id) {
    if (!approvedUser.address?.region) {
      await fetch(`${base}/issuing/users/${encodeURIComponent(approvedUser.id)}`, {
        method: 'PATCH',
        headers: { 'Api-Key': env.rainApiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address: { ...(approvedUser.address || {}), region: 'SP' },
        }),
      }).catch(() => {});
    }
    await patchUserKycData(userId, { ...kycData, va_sandbox_user_id: approvedUser.id }, env);
    userRow.kyc_data = { ...kycData, va_sandbox_user_id: approvedUser.id };
    return approvedUser.id;
  }
  return userRow.rain_user_id || '';
}

async function fetchUserRow(userId: string, env: VirtualAccountEnv) {
  const res = await fetch(
    `${env.supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(userId)}&select=id,rain_user_id,kyc_status,kyc_data&limit=1`,
    {
      headers: {
        apikey: env.supabaseKey,
        Authorization: `Bearer ${env.supabaseKey}`,
      },
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function patchUserKycData(userId: string, kycData: Record<string, any>, env: VirtualAccountEnv) {
  await fetch(`${env.supabaseUrl}/rest/v1/users?id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.supabaseKey,
      Authorization: `Bearer ${env.supabaseKey}`,
    },
    body: JSON.stringify({ kyc_data: kycData }),
  });
}

export async function handleGetVirtualAccount(userId: string, env: VirtualAccountEnv) {
  const userRow = await fetchUserRow(userId, env);
  if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };

  const kycData = userRow.kyc_data || {};
  const base = getRainV1Base(env.rainApiUrl);
  const isSandbox = base.includes('api-dev.rain.xyz');
  const targetRainUserId = isSandbox
    ? (kycData.va_sandbox_user_id || userRow.rain_user_id || '')
    : (userRow.rain_user_id || '');

  let limits: any = null;
  let liveTransfers: any[] = [];
  if (targetRainUserId && env.rainApiUrl && env.rainApiKey) {
    const [limRes, txRes] = await Promise.all([
      fetch(`${base}/limits?userId=${encodeURIComponent(targetRainUserId)}`, {
        headers: { 'Api-Key': env.rainApiKey },
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
      fetch(`${base}/issuing/transactions?type=transfer&userId=${encodeURIComponent(targetRainUserId)}&limit=25`, {
        headers: { 'Api-Key': env.rainApiKey },
        signal: AbortSignal.timeout(4000),
      }).catch(() => null),
    ]);
    if (limRes?.ok) {
      limits = await limRes.json().catch(() => null);
    }
    if (txRes?.ok) {
      const txJson = await txRes.json().catch(() => []);
      const txArr = Array.isArray(txJson) ? txJson : (Array.isArray(txJson?.transactions) ? txJson.transactions : []);
      liveTransfers = txArr.map((tx: any) => {
        const t = tx?.transfer || tx;
        const src = t?.source || {};
        const dst = t?.destination || {};
        const isOfframp = String(src?.currency || '').toLowerCase() === 'usdc' || String(dst?.currency || '').toLowerCase() === 'usd';
        return {
          id: String(tx?.id || t?.id || ''),
          event: 'transactionTransfer.live',
          status: String(t?.status || 'processing').toLowerCase(),
          refundReason: t?.refundReason || null,
          amount: Number(src?.amount ?? dst?.amount ?? 0),
          currency: String(src?.currency || dst?.currency || 'usd').toUpperCase(),
          rail: String(src?.rail || dst?.rail || 'ach').toLowerCase(),
          direction: isOfframp ? 'offramp' : 'onramp',
          memo: src?.memo || null,
          updatedAt: String(t?.updatedAt || t?.createdAt || new Date().toISOString()),
        };
      }).filter((item: any) => item.id);
    }
  }

  const storedTransfers = Array.isArray(kycData.va_transfers) ? kycData.va_transfers : [];
  const mergedMap = new Map<string, any>();
  for (const item of storedTransfers) {
    if (item?.id) mergedMap.set(String(item.id), item);
  }
  for (const item of liveTransfers) {
    const prev = mergedMap.get(String(item.id));
    if (!prev || new Date(item.updatedAt || 0).getTime() >= new Date(prev.updatedAt || 0).getTime()) {
      mergedMap.set(String(item.id), { ...(prev || {}), ...item });
    }
  }
  const transfers = Array.from(mergedMap.values())
    .sort((a, b) => new Date(b?.updatedAt || 0).getTime() - new Date(a?.updatedAt || 0).getTime())
    .slice(0, 50);

  return {
    status: 200,
    body: {
      virtualAccount: kycData.virtual_account || null,
      paymentAccounts: Array.isArray(kycData.payment_accounts) ? kycData.payment_accounts : [],
      offrampRoutes: Array.isArray(kycData.offramp_routes) ? kycData.offramp_routes : [],
      vaTermsAccepted: Boolean(kycData.va_terms_accepted),
      kycStatus: userRow.kyc_status || 'PENDING',
      rainUserId: targetRainUserId || userRow.rain_user_id || '',
      isSandbox,
      transfers,
      limits,
    },
  };
}

export async function handleCreateVirtualAccount(
  userId: string,
  body: any,
  env: VirtualAccountEnv
) {
  const userRow = await fetchUserRow(userId, env);
  if (!userRow) return { status: 404, body: { error: 'Usuário não encontrado.' } };

  const kycData = userRow.kyc_data || {};
  const targetRainUserId = await resolveTargetRainUserId(userId, userRow, env);
  if (!targetRainUserId) {
    return { status: 403, body: { error: 'Conclua o KYC antes de criar sua Virtual Account.' } };
  }

  const acceptTerms = Boolean(body?.acceptTerms || kycData.va_terms_accepted);
  if (!acceptTerms) {
    return { status: 400, body: { error: 'É necessário aceitar os Termos de Uso de Virtual Accounts.' } };
  }

  if (kycData.virtual_account?.id && kycData.virtual_account?.status === 'active') {
    return { status: 200, body: { virtualAccount: kycData.virtual_account, alreadyExists: true } };
  }

  const destAddr = String(
    body?.destinationAddress || process.env.TREASURY_EVM_ADDRESS || ''
  ).trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(destAddr)) {
    return { status: 400, body: { error: 'Endereço EVM de destino inválido (formato 0x...).' } };
  }

  const base = getRainV1Base(env.rainApiUrl);
  const rainRes = await fetch(`${base}/payment-routes`, {
    method: 'POST',
    headers: {
      'Api-Key': env.rainApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      userId: targetRainUserId,
      source: { currency: 'usd', rail: 'ach' },
      destination: {
        currency: 'usdc',
        rail: 'base',
        address: { type: 'onchain', address: destAddr },
      },
    }),
  });

  const rainData = await rainRes.json().catch(() => ({}));
  if (!rainRes.ok) {
    return {
      status: rainRes.status,
      body: {
        error: rainData.message || 'Erro ao criar Virtual Account na Rain.',
        code: rainData.code,
        details: rainData,
      },
    };
  }

  const latestKycData = userRow.kyc_data || kycData;
  const updatedKycData = {
    ...latestKycData,
    va_terms_accepted: true,
    va_terms_accepted_at: latestKycData.va_terms_accepted_at || new Date().toISOString(),
    virtual_account: {
      id: rainData.id,
      status: rainData.status || 'active',
      source: rainData.source,
      destination: rainData.destination,
      depositAddresses: rainData.depositAddresses || (rainData.depositAddress ? [rainData.depositAddress] : []),
      createdAt: rainData.createdAt || new Date().toISOString(),
      updatedAt: rainData.updatedAt || new Date().toISOString(),
    },
  };

  await patchUserKycData(userId, updatedKycData, env);
  return { status: 200, body: { virtualAccount: updatedKycData.virtual_account } };
}

export async function handleCreatePaymentAccount(
  userId: string,
  body: any,
  env: VirtualAccountEnv
) {
  const userRow = await fetchUserRow(userId, env);
  if (!userRow) {
    return { status: 404, body: { error: 'Usuário não encontrado.' } };
  }
  const targetRainUserId = await resolveTargetRainUserId(userId, userRow, env);
  if (!targetRainUserId) {
    return { status: 403, body: { error: 'Usuário sem Rain ID aprovado.' } };
  }

  const base = getRainV1Base(env.rainApiUrl);
  const payload = {
    type: 'externalFiatAccount',
    nickname: String(body?.nickname || 'Conta Bancária EUA').slice(0, 64),
    userId: targetRainUserId,
    externalFiatAccount: {
      currency: 'usd',
      rail: body?.rail === 'wire' ? 'wire' : 'ach',
      thirdParty: Boolean(body?.thirdParty),
      beneficiaryType: 'individual',
      beneficiaryFirstName: String(body?.beneficiaryFirstName || '').trim(),
      beneficiaryLastName: String(body?.beneficiaryLastName || '').trim(),
      beneficiaryAddress: {
        addressLine1: String(body?.addressLine1 || '').trim(),
        city: String(body?.city || '').trim(),
        region: String(body?.region || '').trim(),
        postalCode: String(body?.postalCode || '').trim(),
        countryCode: String(body?.countryCode || 'US').trim().toUpperCase(),
      },
      accountNumber: String(body?.accountNumber || '').trim(),
      routingNumber: String(body?.routingNumber || '').trim(),
      bankAccountType: body?.bankAccountType === 'savings' ? 'savings' : 'checking',
    },
  };

  const rainRes = await fetch(`${base}/payment-accounts`, {
    method: 'POST',
    headers: {
      'Api-Key': env.rainApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const rainData = await rainRes.json().catch(() => ({}));
  if (!rainRes.ok) {
    return { status: rainRes.status, body: { error: rainData.message || 'Erro ao cadastrar conta bancária.', details: rainData } };
  }

  const kycData = userRow.kyc_data || {};
  const existing = Array.isArray(kycData.payment_accounts) ? kycData.payment_accounts : [];
  const updatedKycData = {
    ...kycData,
    payment_accounts: [rainData, ...existing.filter((p: any) => p.id !== rainData.id)],
  };
  await patchUserKycData(userId, updatedKycData, env);

  return { status: 200, body: { paymentAccount: rainData } };
}

export async function handleCreateOfframpRoute(
  userId: string,
  body: any,
  env: VirtualAccountEnv
) {
  const userRow = await fetchUserRow(userId, env);
  if (!userRow) {
    return { status: 404, body: { error: 'Usuário não encontrado.' } };
  }
  const targetRainUserId = await resolveTargetRainUserId(userId, userRow, env);
  if (!targetRainUserId) {
    return { status: 403, body: { error: 'Usuário sem Rain ID aprovado.' } };
  }

  const paymentAccountId = String(body?.paymentAccountId || '').trim();
  const rail = body?.rail === 'wire' ? 'wire' : 'ach';
  const refundAddress = String(body?.refundAddress || process.env.TREASURY_EVM_ADDRESS || '').trim();

  if (!paymentAccountId) {
    return { status: 400, body: { error: 'paymentAccountId é obrigatório.' } };
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(refundAddress)) {
    return { status: 400, body: { error: 'refundAddress EVM inválido.' } };
  }

  const base = getRainV1Base(env.rainApiUrl);
  const rainRes = await fetch(`${base}/payment-routes`, {
    method: 'POST',
    headers: {
      'Api-Key': env.rainApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      userId: targetRainUserId,
      source: { currency: 'usdc', rail: 'base' },
      destination: {
        currency: 'usd',
        rail,
        address: { type: 'paymentAccount', id: paymentAccountId },
      },
      refundAddress,
    }),
  });

  const rainData = await rainRes.json().catch(() => ({}));
  if (!rainRes.ok) {
    return { status: rainRes.status, body: { error: rainData.message || 'Erro ao criar rota de saque.', details: rainData } };
  }

  const kycData = userRow.kyc_data || {};
  const existing = Array.isArray(kycData.offramp_routes) ? kycData.offramp_routes : [];
  const updatedKycData = {
    ...kycData,
    offramp_routes: [rainData, ...existing.filter((r: any) => r.id !== rainData.id)],
  };
  await patchUserKycData(userId, updatedKycData, env);

  return { status: 200, body: { offrampRoute: rainData } };
}

export async function handleSimulateVaTransfer(
  userId: string,
  body: any,
  env: VirtualAccountEnv
) {
  const base = getRainV1Base(env.rainApiUrl);
  const paymentRouteId = String(body?.paymentRouteId || '').trim();
  const amountStr = String(body?.amount || '100');
  const direction = body?.direction === 'offramp' ? 'offramp' : 'onramp';
  const rainRes = await fetch(`${base}/simulate/payment-routes`, {
    method: 'POST',
    headers: {
      'Api-Key': env.rainApiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      paymentRouteId,
      amount: amountStr,
      ...(body?.memo ? { memo: String(body.memo) } : {}),
    }),
  });
  const data = await rainRes.json().catch(() => ({}));

  if (rainRes.ok && userId) {
    try {
      const userRow = await fetchUserRow(userId, env);
      if (userRow) {
        const kycData = userRow.kyc_data || {};
        const prev = Array.isArray(kycData.va_transfers) ? kycData.va_transfers : [];
        const numericAmt = Number(amountStr);
        const isMicro = Number.isFinite(numericAmt) && numericAmt < 2 && direction === 'onramp';
        const simEntry = {
          id: `sim_${paymentRouteId.slice(0, 8)}_${Date.now()}`,
          event: isMicro ? 'microDeposit.received' : 'transactionTransfer.created',
          status: isMicro ? 'micro_deposit' : 'processing',
          refundReason: null,
          amount: Number.isFinite(numericAmt) ? numericAmt : 0,
          currency: 'USD',
          rail: direction === 'offramp' ? 'ach' : 'ach',
          direction,
          memo: body?.memo ? String(body.memo) : (isMicro ? 'Micro-depósito simulado (< $2)' : direction === 'offramp' ? 'Saque simulado USD' : 'Depósito ACH simulado'),
          updatedAt: new Date().toISOString(),
        };
        await patchUserKycData(
          userId,
          { ...kycData, va_transfers: [simEntry, ...prev].slice(0, 50) },
          env
        );
      }
    } catch {
      // non-fatal local log
    }
  }

  return { status: rainRes.status, body: data };
}
