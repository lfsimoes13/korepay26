-- ShiftPay SQL Migration: Double-Entry Ledger & User KYC
-- Cole este script no SQL Editor do seu painel do Supabase para inicializar as tabelas.

-- 1. Tabela de Usuários (KYC e controle de Onboarding)
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY, -- 'user_email' ou o UUID retornado pelo Privy/Rain
    email TEXT UNIQUE NOT NULL,
    kyc_status TEXT DEFAULT 'PENDING' CHECK (kyc_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    kyc_data JSONB DEFAULT '{}'::jsonb,
    rain_user_id TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexa o e-mail para buscas rápidas no login
CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);

-- 2. Tabela de Cartões (Mapeamento de CardId -> UserId)
CREATE TABLE IF NOT EXISTS public.cards (
    id TEXT PRIMARY KEY, -- ID do cartão retornado pela Rain
    user_id TEXT REFERENCES public.users(id) ON DELETE CASCADE,
    last4 TEXT,
    status TEXT DEFAULT 'ACTIVE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabela para persistir holds ativos de autorização (para reconciliação posterior de webhook)
CREATE TABLE IF NOT EXISTS public.active_holds (
    tx_id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES public.users(id) ON DELETE CASCADE,
    amount NUMERIC(18, 4) NOT NULL,
    merchant_name TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.active_holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow service role full access active_holds" ON public.active_holds FOR ALL TO service_role USING (true);

-- 3. Tabela de Journal Entries (Cabeçalho de lançamentos contábeis)
CREATE TABLE IF NOT EXISTS public.journal_entries (
    id TEXT PRIMARY KEY, -- 'je_xxxx'
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    description TEXT NOT NULL,
    external_tx_id TEXT UNIQUE -- ID da transação da Rain ou Hash da blockchain para IDEMPOTÊNCIA
);

-- Indexa o external_tx_id para velocidade na validação de idempotência
CREATE INDEX IF NOT EXISTS idx_je_external_tx_id ON public.journal_entries(external_tx_id);

-- 4. Tabela de Ledger Legs (Pernas contábeis de débito e crédito)
CREATE TABLE IF NOT EXISTS public.ledger_legs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id TEXT REFERENCES public.journal_entries(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL, -- 'user_<id>', 'treasury' ou 'processor'
    book TEXT NOT NULL, -- 'due', 'card_pending', 'card_posted', 'fees', 'treasury_cash', etc.
    amount NUMERIC(18, 4) NOT NULL, -- Positivo para Crédito, Negativo para Débito
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexa contas e books para agilizar o cálculo de saldos
CREATE INDEX IF NOT EXISTS idx_legs_account_book ON public.ledger_legs(account_id, book);

-- 5. Habilitar segurança Row-Level Security (RLS) se necessário, ou permitir leitura interna
-- Por padrão, desativamos RLS ou criamos políticas simples de acesso para permitir chamadas do backend
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_legs ENABLE ROW LEVEL SECURITY;

-- Políticas de acesso livre para chaves de serviço do backend (Service Role Key)
CREATE POLICY "Allow service role full access users" ON public.users FOR ALL TO service_role USING (true);
CREATE POLICY "Allow service role full access cards" ON public.cards FOR ALL TO service_role USING (true);
CREATE POLICY "Allow service role full access journal_entries" ON public.journal_entries FOR ALL TO service_role USING (true);
CREATE POLICY "Allow service role full access ledger_legs" ON public.ledger_legs FOR ALL TO service_role USING (true);

-- Políticas RLS adicionais para usuários autenticados via JWT Privy integrado (opcional)
CREATE POLICY "Allow users to read their own profile" ON public.users FOR SELECT TO authenticated USING (id = auth.uid() OR email = auth.jwt()->>'email');
CREATE POLICY "Allow users to read their own cards" ON public.cards FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "Allow users to read their own ledger legs" ON public.ledger_legs FOR SELECT TO authenticated USING (account_id = 'user_' || auth.uid() OR account_id = 'user_' || auth.jwt()->>'email');
CREATE POLICY "Allow users to read their own active holds" ON public.active_holds FOR SELECT TO authenticated USING (user_id = auth.uid() OR user_id = auth.jwt()->>'email');

-- 5. Função RPC para inserção atômica de lançamentos de partidas dobradas (Garante transações ACID)
CREATE OR REPLACE FUNCTION public.create_journal_entry(
  p_id TEXT,
  p_description TEXT,
  p_external_tx_id TEXT,
  p_legs JSONB
) RETURNS VOID AS $$
DECLARE
  leg_record RECORD;
  legs_sum NUMERIC := 0;
BEGIN
  -- Valida se a soma das pernas é zero
  FOR leg_record IN SELECT * FROM jsonb_to_recordset(p_legs) AS (amount NUMERIC) LOOP
    legs_sum := legs_sum + leg_record.amount;
  END LOOP;

  IF ABS(legs_sum) > 0.0001 THEN
    RAISE EXCEPTION 'Erro Contábil: Os lançamentos devem somar zero. Soma: %', legs_sum;
  END IF;

  -- Validação de Idempotência
  IF p_external_tx_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.journal_entries WHERE external_tx_id = p_external_tx_id) THEN
    RAISE EXCEPTION 'Idempotency Block: Transação % já processada.', p_external_tx_id;
  END IF;

  -- Insere o cabeçalho (Journal Entry)
  INSERT INTO public.journal_entries (id, description, external_tx_id)
  VALUES (p_id, p_description, p_external_tx_id);

  -- Insere os lançamentos individuais (Legs)
  INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
  SELECT p_id, account_id, book, amount
  FROM jsonb_to_recordset(p_legs) AS (account_id TEXT, book TEXT, amount NUMERIC);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Função RPC para autorização atômica de transações de cartão (Partner-Managed Real-Time Auth)
CREATE OR REPLACE FUNCTION public.authorize_card_transaction(
  p_tx_id TEXT,
  p_user_id TEXT,
  p_card_id TEXT,
  p_amount NUMERIC,
  p_fee NUMERIC,
  p_merchant_name TEXT,
  p_je_id TEXT
) RETURNS JSONB AS $$
DECLARE
  v_user_status TEXT;
  v_card_status TEXT;
  v_available NUMERIC := 0;
  v_total_required NUMERIC := p_amount + p_fee;
  v_account_id TEXT := 'user_' || p_user_id;
BEGIN
  -- 1. Idempotência: Se já existe em journal_entries ou active_holds, retorna ALREADY_APPROVED
  IF EXISTS (SELECT 1 FROM public.journal_entries WHERE external_tx_id = p_tx_id) OR
     EXISTS (SELECT 1 FROM public.active_holds WHERE tx_id = p_tx_id) THEN
    RETURN jsonb_build_object('status', 'ALREADY_APPROVED', 'approved', true);
  END IF;

  -- 2. Validar se o usuário existe e não está suspenso
  SELECT kyc_status INTO v_user_status FROM public.users WHERE id = p_user_id OR rain_user_id = p_user_id LIMIT 1;
  IF v_user_status IS NOT NULL AND v_user_status = 'REJECTED' THEN
    RETURN jsonb_build_object('status', 'DECLINED', 'approved', false, 'rejectionCode', 'NOT_PERMITTED', 'reason', 'User KYC rejected or suspended');
  END IF;

  -- 3. Validar status do cartão (se cadastrado)
  IF p_card_id IS NOT NULL THEN
    SELECT status INTO v_card_status FROM public.cards WHERE id = p_card_id LIMIT 1;
    IF v_card_status IS NOT NULL AND v_card_status != 'ACTIVE' THEN
      RETURN jsonb_build_object('status', 'DECLINED', 'approved', false, 'rejectionCode', 'NOT_PERMITTED', 'reason', 'Card is not active');
    END IF;
  END IF;

  -- 4. Cálculo Atômico de Saldo: available = -(due + card_pending + card_posted + fees)
  SELECT -COALESCE(SUM(amount), 0)
  INTO v_available
  FROM public.ledger_legs
  WHERE account_id = v_account_id;

  IF v_available < v_total_required THEN
    RETURN jsonb_build_object(
      'status', 'DECLINED',
      'approved', false,
      'rejectionCode', 'INSUFFICIENT_FUNDS',
      'available', v_available,
      'required', v_total_required
    );
  END IF;

  -- 5. Inserir Journal Entry
  INSERT INTO public.journal_entries (id, description, external_tx_id)
  VALUES (p_je_id, 'Auth Hold: ' || p_merchant_name, p_tx_id);

  -- 6. Inserir Pernas do Ledger
  -- Perna 1: Débito temporário pendente do usuário
  INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
  VALUES (p_je_id, v_account_id, 'card_pending', v_total_required);

  -- Perna 2: Crédito na conta da processadora
  INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
  VALUES (p_je_id, 'processor', 'processor_auth', -p_amount);

  -- Perna 3: Crédito na tesouraria (tarifa)
  INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
  VALUES (p_je_id, 'treasury', 'fees', -p_fee);

  -- 7. Registrar Active Hold
  INSERT INTO public.active_holds (tx_id, user_id, amount, merchant_name)
  VALUES (p_tx_id, p_user_id, p_amount, p_merchant_name)
  ON CONFLICT (tx_id) DO NOTHING;

  RETURN jsonb_build_object(
    'status', 'APPROVED',
    'approved', true,
    'holdAmount', p_amount,
    'totalReserved', v_total_required,
    'newAvailable', v_available - v_total_required
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Função RPC para Reconciliação / Reversão / Liquidação de Transação de Cartão
CREATE OR REPLACE FUNCTION public.reconcile_card_transaction(
  p_action TEXT, -- 'REVERSAL', 'SETTLEMENT', 'REFUND'
  p_auth_id TEXT,
  p_clearing_id TEXT,
  p_final_amount NUMERIC,
  p_merchant_name TEXT,
  p_fallback_user_id TEXT
) RETURNS JSONB AS $$
DECLARE
  v_hold RECORD;
  v_user_id TEXT;
  v_hold_amount NUMERIC := 0;
  v_hold_fee NUMERIC := 0;
  v_final_fee NUMERIC := 0;
  v_je_id TEXT := 'je_' || substr(md5(random()::text), 1, 9);
BEGIN
  -- Idempotência: Se já processamos este clearingId ou reversão
  IF p_clearing_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.journal_entries WHERE external_tx_id = p_clearing_id) THEN
    RETURN jsonb_build_object('status', 'ALREADY_PROCESSED', 'action', p_action);
  END IF;

  -- Buscar Hold existente
  SELECT * INTO v_hold FROM public.active_holds WHERE tx_id = p_auth_id LIMIT 1;

  IF FOUND THEN
    v_user_id := v_hold.user_id;
    v_hold_amount := v_hold.amount;
    v_hold_fee := ROUND(v_hold_amount * 0.01, 4);
  ELSE
    v_user_id := p_fallback_user_id;
    v_hold_amount := 0;
    v_hold_fee := 0;
  END IF;

  v_final_fee := ROUND(p_final_amount * 0.01, 4);

  IF p_action = 'REVERSAL' THEN
    -- Cancelamento / Expiração de Autorização: remove o hold contábil
    IF FOUND THEN
      INSERT INTO public.journal_entries (id, description, external_tx_id)
      VALUES (v_je_id, 'Reversão de Auth Hold: ' || v_hold.merchant_name, p_clearing_id);

      INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
      VALUES
        (v_je_id, 'user_' || v_user_id, 'card_pending', -(v_hold_amount + v_hold_fee)),
        (v_je_id, 'processor', 'processor_auth', v_hold_amount),
        (v_je_id, 'treasury', 'fees', v_hold_fee);

      DELETE FROM public.active_holds WHERE tx_id = p_auth_id;
      RETURN jsonb_build_object('status', 'REVERSED', 'releasedAmount', v_hold_amount);
    ELSE
      RETURN jsonb_build_object('status', 'NO_HOLD_FOUND', 'authId', p_auth_id);
    END IF;

  ELSIF p_action = 'SETTLEMENT' THEN
    -- Liquidação final (clearing)
    INSERT INTO public.journal_entries (id, description, external_tx_id)
    VALUES (v_je_id, 'Liquidação Visa: ' || COALESCE(v_hold.merchant_name, p_merchant_name), p_clearing_id);

    IF FOUND THEN
      INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
      VALUES
        (v_je_id, 'user_' || v_user_id, 'card_pending', -(v_hold_amount + v_hold_fee)),
        (v_je_id, 'processor', 'processor_auth', v_hold_amount),
        (v_je_id, 'treasury', 'fees', v_hold_fee),
        (v_je_id, 'user_' || v_user_id, 'card_posted', p_final_amount),
        (v_je_id, 'processor', 'processor_cash', -p_final_amount),
        (v_je_id, 'user_' || v_user_id, 'fees', v_final_fee),
        (v_je_id, 'treasury', 'fees', -v_final_fee);

      DELETE FROM public.active_holds WHERE tx_id = p_auth_id;
    ELSE
      INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
      VALUES
        (v_je_id, 'user_' || v_user_id, 'card_posted', p_final_amount),
        (v_je_id, 'processor', 'processor_cash', -p_final_amount),
        (v_je_id, 'user_' || v_user_id, 'fees', v_final_fee),
        (v_je_id, 'treasury', 'fees', -v_final_fee);
    END IF;

    RETURN jsonb_build_object('status', 'SETTLED', 'amount', p_final_amount);

  ELSIF p_action = 'REFUND' THEN
    INSERT INTO public.journal_entries (id, description, external_tx_id)
    VALUES (v_je_id, 'Reembolso Visa: ' || p_merchant_name, p_clearing_id);

    INSERT INTO public.ledger_legs (journal_entry_id, account_id, book, amount)
    VALUES
      (v_je_id, 'user_' || v_user_id, 'card_posted', -p_final_amount),
      (v_je_id, 'processor', 'processor_cash', p_final_amount);

    RETURN jsonb_build_object('status', 'REFUNDED', 'amount', p_final_amount);
  END IF;

  RETURN jsonb_build_object('status', 'UNKNOWN_ACTION');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

