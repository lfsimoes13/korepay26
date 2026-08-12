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


-- Lançar alguns registros de teste iniciais se desejado (Opcional)
-- INSERT INTO public.users (id, email, kyc_status) VALUES ('usr_sandbox_default', 'suporte@shiftpay.com.br', 'APPROVED') ON CONFLICT DO NOTHING;
