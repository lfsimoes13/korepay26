import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle, Clock, Loader2, Shield, XCircle, RefreshCw, User, AtSign } from 'lucide-react';

declare global {
  interface Window {
    snsWebSdk: any;
  }
}

type KycStatus = 'LOADING' | 'SDK_READY' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'UNDER_REVIEW' | 'ERROR';
type AppStep = 'PROFILE' | 'KYC' | 'AGREEMENT';

interface Props {
  userId: string;
  userEmail: string;
  onApproved: () => void;
  onLogout: () => void;
  onSkip?: () => void;
  initialUsername?: string; // passed from App when user already has one
}

const SDN_SDK_URL = 'https://static.sumsub.com/idensic/static/sns-websdk-builder.js';

const ESIGN_TEXT = `E-Sign & Electronic Communications Notice

LAST UPDATED: MAY 7, 2026

Your Consent to Electronic Delivery
You are applying to access ShiftPay Products. If you consent to this E-Sign & Electronic Communications Notice (“Notice”) for ShiftPay Products, it applies even if you do not obtain access to (or are not approved for) a ShiftPay Product.

Your affirmative consent to this Notice (“Your Consent”) permits us to provide you with Communications electronically, enables you to sign and authorize Communications electronically through the use dashboards or application platform interfaces provided by ShiftPay (the "Platform"), and allows ShiftPay and its partners to collect such electronic signatures and authorizations. If you do not consent to electronic delivery of Communications, you will not be able to use the Platform or access ShiftPay Products. By using the Platform, registering for a ShiftPay account, or accessing a ShiftPay Product, you agree that such actions constitute Your Consent to us providing notices to you, your Company Administrators, and your Company Users, including in each case those required by law, and you agree to ensure that all Company Administrators and Company Users consent to receiving user notifications electronically. You understand that Your Consent has the same legal effect as a physical signature. 

You have the right to receive legal disclosures, notices, and communications (together, the “Covered Items”) in paper form by mail, including, without limitation, servicing and collection Communications on your account, legal disclosures, notices and communications that ShiftPay is required to provide in writing regarding your account. We may instead provide these Covered Items to you electronically if you: (1) give us Your Consent to do so and (2) satisfy the System Requirements (as defined below). 

In this Notice: 
“Communications” means all disclosures, notices, agreements, amendments, statements, correspondence, and other information or documents that we are required or choose to provide to you in connection with any ShiftPay Product, whether required by law or otherwise, including without limitation account opening disclosures, periodic statements, privacy notices, fee disclosures, and any other records relating to the servicing, collection, or administration of your account;
“Company” means the company that is applying for or using a ShiftPay Product, and is providing you access to such ShiftPay Product;
“Company Administrator” means an individual at Company with the authority to grant you access to a ShiftPay Product;
“Company User” means an individual authorized to use a ShiftPay Product on Company’s behalf;
“ShiftPay” means ShiftPay Holdings, Inc. and any of its partners, current or future subsidiaries, including without limitation Nimbus LLC d/b/a Third National, ShiftPay Payments Services, Inc., and ShiftPay Products, Inc., affiliates, successors, or assigns; 
“ShiftPay Products” means products or services offered by us, including, without limitation, virtual accounts, credit cards, prepaid cards, or ShiftPay Spend accounts; and
“we,” “us,” and “our” refer to ShiftPay and our service providers.

Duration of Consent
Your Consent will remain effective until:
1. you or we have terminated your access to the ShiftPay Products you are applying for; or 
2. you opt-out of electronic communications. 
If you terminate any ShiftPay Product, your Consent will still continue with respect to the pre-termination rights of ShiftPay (including rights created by Your Consent to this Notice). See your applicable user agreement for information on how to terminate your ShiftPay Product.

Methods of Providing Covered Items
In this document, “provide” means to deliver, give, make available, send, notify of, present, or similar terms. We may provide the Covered Items electronically through files, including those in PDF format, downloaded from our website. It is your responsibility to review the Covered Items promptly, so you can take appropriate action.

Access to Paper Copies
You may make copies of the Covered Items by using the “print” or “save” functionality of the application in which you are viewing the Covered Items (e.g., Web browser, Adobe® Reader® software). We retain copies of the Covered Items for the time periods required by law and will provide you with copies upon request within those time periods. We do not necessarily retain copies for longer than is required by law. Save or print copies of Covered Items to ensure you have them when needed.
You may request a paper copy at no cost of any Covered Item by emailing us at support@goshiftpay.xyz.

Updating Your Contact Information
You agree to keep your electronic contact information current so that we can communicate with you electronically. If your email address or other electronic contact information changes, you must promptly update it by emailing us at support@goshiftpay.xyz. If we send a Communication to the email address or other electronic contact information you have provided and it is returned as undeliverable, you may not receive future Communications until you update your contact information. We are not responsible for any Communications you fail to receive because your contact information is outdated or inaccurate. 

Our Right to Send Paper
We reserve the right to provide the Covered Items in paper form at all times at our discretion even if you have given us Consent to provide it electronically. For example, but without limitation, we may do this if we have a system outage or if we suspect fraud.

Hardware and Software Requirements
To access and retain the Covered Items, you must have a computing or communications device with all of the following (the “System Requirements”):
- working Internet access,
- a Web browser that supports 128-bit encryption (we support the latest version of Chrome®, Firefox®, Microsoft Edge®, or Safari®),
- 16 MB of available memory (32 MB of available memory recommended), and
- a program that can view, save and print PDF files (such as Adobe® Reader® 4.0 or higher).
By providing us your Consent, you confirm you meet the System Requirements.

Withdrawing Your Consent
You are free to withdraw Your Consent at any time and at no charge to you. If you do withdraw Your Consent (“Your Withdrawal”) before you obtain access to or are approved for a ShiftPay Product, Your Withdrawal will prevent you from receiving any of the benefits of ShiftPay Products. If, at any time, you wish to withdraw Your Consent, you may do so by emailing us at support@goshiftpay.xyz. Your Withdrawal will be deemed to be received and effective when we receive your email stating that you wish to withdraw Your Consent. Your Withdrawal will have no effect on the validity or enforceability of any prior electronic Communications.

Acknowledging Your Ability to Access and Consenting to Receive Electronic Communications
By providing Your Consent: 
1. you confirm that you have read and agreed to the terms of this Notice;
2. you confirm that you have access to hardware and software that meets the System Requirements; 
3. you agree to receive Covered Items electronically; and 
4. you confirm that you are able to access, print, or store Covered Items provided to you.`;

const CARD_TERMS_TEXT = `TERMOS DO CARTÃO SHIFTPAY

Estes Termos do Cartão ShiftPay regem o uso do seu cartão de débito virtual corporativo Shift Carbon associado à sua conta.

1. Limites de Gastos e Uso
O cartão corporativo ShiftPay é destinado exclusivamente a despesas empresariais e compras corporativas autorizadas. O limite de gastos é dinâmico, baseado no saldo de colateral de ativos digitais mantidos sob custódia fiduciária na plataforma.

2. Responsabilidades do Portador
O portador do cartão compromete-se a manter as credenciais e PIN em segurança absoluta, não compartilhando dados sensíveis com terceiros. Compras fraudulentas ou contestadas indevidamente sofrerão as sanções contratuais cabíveis.

3. Tarifas e Custos
As transações de compra e recarga em rede podem estar sujeitas a taxas locais de conversão cambial e taxa administrativa de 1% conforme descrito em nossa tabela geral de tarifas da plataforma.`;

const PRIVACY_TEXT = `SHIFTPAY PRIVACY POLICY

Last updated: July 16, 2026

AT A GLANCE
Who we are: “ShiftPay” refers to ShiftPay Holdings, Inc. and its affiliates, successors, assigns, and subsidiaries, including without limitation Nimbus LLC, doing business as Third National and Third National LLC, ShiftPay Liquidity LLC, ShiftPay Payments Services, Inc., and ShiftPay Products, Inc. ShiftPay is a financial technology provider. We are not a bank and do not hold deposits.

What we collect: Identifiers (name, email), government IDs, financial/transaction data, and wallet addresses.

Why we collect it: To provide services, verify your identity (KYC), prevent fraud, and comply with financial regulations.

Your choice: You have rights to access, delete, or correct your data depending on where you live.

Blockchain: Some data (wallet addresses, transaction amounts) is recorded permanently on public blockchains and cannot be deleted.

TABLE OF CONTENTS
1. Scope and Applicability
2. Entity Roles and Data Flows
3. Personal Information We Collect
4. How and Why We Use Personal Information
5. Legal Bases for Processing
6. Biometric Information Notice
7. Blockchain, Stablecoin, and Digital Asset Disclosures
8. How We Share Personal Information
9. Financial Privacy Notice and GLBA
10. International Transfers
11. Retention
12. Security
13. Cookies, Tracking, Analytics, and Advertising
14. Automated Processing and Decision-Making
15. Your Privacy Rights
16. U.S. State Privacy Rights
17. EEA, UK, and Swiss Disclosures
18. Brazilian Resident Disclosures
19. Data Portability and Open Finance
20. Children’s Privacy
21. Changes to This Privacy Policy
22. Contact Us

1. Scope and Applicability
This Privacy Policy applies to the following products and services:
- ShiftPay services: ShiftPay’s website, dashboards, partner-facing financial infrastructure, ShiftPay Cards, card terms, authorized user services, stablecoin settlement services, and related services.
- ShiftPay Card services: ShiftPay Card’s website, mobile application, consumer card services, wallet-based authentication, PIN recovery, digital asset collateral functionality, and related account services.
- Third National services: Nimbus LLC, doing business as Third National and Third National LLC: Third National website, card issuance, licensed lending, licensed money transmission, payment, settlement, and related services, as applicable.
- European services: ShiftPay Financial Services Europe Limited: European data processing and financial services where we determine the purposes and means of processing EU resident data.

This Privacy Policy does not apply to third-party websites, applications, or services that are governed by their own privacy notices.

2. Entity Roles and Data Flows
Important Regulatory Disclaimer: ShiftPay is a financial technology company. ShiftPay and its affiliates (including Nimbus LLC, ShiftPay Liquidity LLC, ShiftPay Payments Services, Inc., and ShiftPay Products, Inc.) are not banks, exchanges, or asset custodians. ShiftPay does not provide FDIC insurance or hold deposits. Where applicable, banking and deposit services are provided by our respective regulated banking partners.

ShiftPay provides financial technology, card, payment, stablecoin, and related services through different products and operating entities. The entity responsible for your information depends on the product you use and the purpose of processing.

3. Personal Information We Collect
We collect personal information directly from you, automatically through our services, from third parties, and through your use of our financial products and services.
Identifiers and contact information: Name, email address, phone number, date of birth, residential address, shipping address, account credentials, and similar information.
Government identification information: Social Security number, CPF/RG/CNH, driver’s license information, passport information, government-issued identification numbers, and related verification information.
Financial and account information: Account balances, transaction history, payment history, financial data, repayment history where applicable, and related account information.
Wallet and blockchain information: Wallet addresses, cryptocurrency type and amount used as collateral, on-chain transaction data, transaction metadata, settlement activity, and wallet addresses associated with settlement activity.
Biometric information: Facial geometry or biometric identifiers derived from government identification documents and live images, where used for identity verification.

4. How and Why We Use Personal Information
We use personal information for business, commercial, operational, and regulatory purposes, including to:
- Establish, maintain, and service accounts.
- Verify identity and perform KYC, AML, sanctions screening, customer identification, fraud detection, and onboarding.
- Process, authorize, settle, and monitor transactions.
- Send communications about your account, security, notices, and policy updates.

5. Legal Bases for Processing
We process personal data only where we have a lawful basis: performance of a contract, compliance with legal obligations, legitimate interests, or your consent.

6. Biometric Information Notice
Where we use biometric verification, we or our identity verification service provider derive facial geometry from your government ID and a live image you provide. We retain biometric information only as long as necessary or within three (3) years of your last interaction with us, whichever occurs first, unless a different period is required by applicable law.

7. Blockchain, Stablecoin, and Digital Asset Disclosures
Some ShiftPay services support stablecoin, digital asset, wallet, or blockchain-enabled settlement features. Blockchain networks are distributed ledgers that are generally immutable, and transaction details such as wallet addresses, timestamps, transaction amounts, and asset type (e.g., USDC, USDT) may be recorded permanently on-chain.

8. How We Share Personal Information
We may share personal information with ShiftPay entities, identity verification providers, cloud infrastructure vendors, card networks, and banking partners to verify identity, process transactions, and comply with law.

9. Financial Privacy Notice and GLBA
If you obtain financial products or services from us for personal, family, or household purposes, our separate Financial Privacy Notice describes how we collect, share, and protect nonpublic personal information.

10. International Transfers
We may transfer, store, or process personal information in the United States and other jurisdictions where we, ShiftPay entities, or partners operate.

11. Retention
We retain personal information for as long as necessary to provide services, comply with legal and regulatory obligations, resolve disputes, prevent fraud, and maintain compliance.

12. Security
We maintain administrative, technical, and physical safeguards designed to protect personal information from unauthorized access, disclosure, alteration, or destruction.

13. Cookies, Tracking, Analytics, and Advertising
We may use cookies, pixels, and analytics tools to operate our services, recognize users, remember preferences, and measure performance.

14. Automated Processing and Decision-Making
We may use automated systems to support fraud detection, sanctions screening, transaction monitoring, identity verification, and risk management.

15. Your Privacy Rights
Depending on your location, you may have rights to access, correct, delete, port, restrict, or object to processing of your personal information.

16. U.S. State Privacy Rights
Residents of certain U.S. states may have rights to request access, correction, deletion, portability, or information about categories of personal information collected.

17. EEA, UK, and Swiss Disclosures
For individuals located in the European Economic Area (EEA), the United Kingdom (UK), or Switzerland, we process personal data in accordance with applicable data protection laws.

18. Brazilian Resident Disclosures
If you are a resident of Brazil, you may have specific rights under the Lei Geral de Proteção de Dados (LGPD). Transfers from Brazil are protected by approved contractual clauses.
DPO in Brazil: Barcellos Tucunduva Advogados, Dr. Luiz Fernando Andrade, privacidade@btlaw.com.br, +55 (11) 3069 9080.

19. Data Portability and Open Finance
Where available and required by law, we support your ability to access and move your financial data.

20. Children’s Privacy
Our services are not directed to individuals under 18 years of age.

21. Changes to This Privacy Policy
We may update this Privacy Policy from time to time.

22. Contact Us
For questions about this Privacy Policy or to exercise privacy rights, contact: privacy@goshiftpay.xyz or dpo@goshiftpay.xyz.`;

const TOS_TEXT = `TERMOS DE SERVIÇO DA PLATAFORMA SHIFTPAY

Termos de Serviço regendo o acesso à plataforma digital ShiftPay e seus serviços integrados.

1. Escopo da Plataforma
A ShiftPay fornece serviços de tesouraria digital, carteira de depósitos contábeis baseada em USDT e integração de limites de cartões pré-pagos. Não somos um banco comercial tradicional, mas uma plataforma financeira e tecnológica.

2. Elegibilidade e Cadastro
Para utilizar a plataforma, o usuário deve possuir capacidade jurídica plena, ter concluído o fluxo obrigatório de verificação de identidade (KYC) e mantido a sua conta corporativa ativa e em conformidade.

3. Regras de Limite Sandbox
Durante o período de testes sandbox, as transações e saldos simulados são fictícios e o limite máximo está restrito às cotas de teste autorizadas pelo administrador da rede.`;

export const KYCScreen: React.FC<Props> = ({ userId, userEmail, onApproved, onLogout, onSkip: _onSkip, initialUsername }) => {
  // ── Step: profile first, then KYC ─────────────────────────────────────────
  const [step, setStep] = useState<AppStep>(initialUsername ? 'KYC' : 'PROFILE');

  const handleKycApproved = useCallback(() => {
    const acceptedKey = `shiftpay_agreements_accepted_${userId}`;
    if (localStorage.getItem(acceptedKey) === 'true') {
      onApproved();
    } else {
      setStep('AGREEMENT');
    }
  }, [userId, onApproved]);

  // ── Profile step state ─────────────────────────────────────────────────────
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState(initialUsername || '');
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const usernameDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Agreements state ──────────────────────────────────────────────────────
  const [checked1, setChecked1] = useState(false);
  const [checked2, setChecked2] = useState(false);
  const [checked3, setChecked3] = useState(false);
  const [checked4, setChecked4] = useState(false);
  const [checked5, setChecked5] = useState(false);
  const [agreementSubmitting, setAgreementSubmitting] = useState(false);
  const [activeModal, setActiveModal] = useState<'esign' | 'card_terms' | 'privacy' | 'tos' | null>(null);

  // ── KYC step state ─────────────────────────────────────────────────────────
  const [status, setStatus] = useState<KycStatus>('LOADING');
  const [errorMsg, setErrorMsg] = useState('');
  const sdkRef = useRef<HTMLDivElement>(null);
  const sdkInstanceRef = useRef<any>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Username availability check (debounced) ────────────────────────────────
  useEffect(() => {
    if (!username || username.length < 3) { setUsernameAvailable(null); return; }
    if (usernameDebounceRef.current) clearTimeout(usernameDebounceRef.current);
    usernameDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch('/api/rain-gateway?action=get-users');
        if (res.ok) {
          const data = await res.json();
          const users: any[] = data.users || [];
          const taken = users.some(
            u => u.id !== userId && u.kyc_data?.username?.toLowerCase() === username.toLowerCase()
          );
          setUsernameAvailable(!taken);
        }
      } catch { setUsernameAvailable(null); }
    }, 500);
  }, [username, userId]);

  // ── Save profile and advance to KYC ───────────────────────────────────────
  const handleSaveProfile = async () => {
    const cleanUsername = username.trim().toLowerCase().replace(/^@/, '');
    if (!fullName.trim() || fullName.trim().split(' ').length < 2) {
      setProfileError('Por favor, insira seu nome completo (nome e sobrenome).');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,15}$/.test(cleanUsername)) {
      setProfileError('Username: 3-15 caracteres, letras, números ou _');
      return;
    }
    setProfileLoading(true);
    setProfileError('');
    try {
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-username', userId, username: cleanUsername, fullName: fullName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar perfil.');
      setStep('KYC');
    } catch (err: any) {
      setProfileError(err.message);
    } finally {
      setProfileLoading(false);
    }
  };

  // ── Fetch KYC token ────────────────────────────────────────────────────────
  const fetchKycToken = useCallback(async (): Promise<string | null> => {
    try {
      const res = await fetch('/api/sumsub-gateway', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get-kyc-token', userId, email: userEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Backend error');
      if (data.kycStatus === 'APPROVED') {
        setStatus('APPROVED');
        setTimeout(handleKycApproved, 3500);
        return null;
      }
      if (data.kycStatus === 'UNDER_REVIEW') {
        setStatus('UNDER_REVIEW');
        startPolling();
        return null;
      }
      return data.token as string;
    } catch (err: any) {
      setErrorMsg(err.message);
      setStatus('ERROR');
      return null;
    }
  }, [userId, userEmail, handleKycApproved]);

  // ── Poll backend status every 8s ───────────────────────────────────────────
  const startPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/sumsub-gateway?action=get-kyc-status&userId=${encodeURIComponent(userId)}&email=${encodeURIComponent(userEmail)}`
        );
        const data = await res.json();
        if (data.kycStatus === 'APPROVED') {
          clearInterval(pollRef.current!);
          setStatus('APPROVED');
          setTimeout(handleKycApproved, 3500);
        } else if (data.kycStatus === 'REJECTED') {
          clearInterval(pollRef.current!);
          setStatus('REJECTED');
        }
      } catch {/* ignore */}
    }, 8000);
  }, [userId, userEmail, handleKycApproved]);

  // ── Init Sumsub Web SDK ────────────────────────────────────────────────────
  const initSDK = useCallback((token: string) => {
    if (!sdkRef.current || !window.snsWebSdk) return;
    sdkInstanceRef.current = window.snsWebSdk
      .init(token, async () => { const t = await fetchKycToken(); return t || token; })
      .withConf({ lang: 'pt', i18n: {} })
      .withOptions({ addViewportTag: false, adaptIframeHeight: true })
      .on('idCheck.onApplicantLoaded', () => setStatus('SDK_READY'))
      .on('idCheck.onApplicantSubmitted', () => { setStatus('SUBMITTED'); startPolling(); })
      .on('idCheck.onApplicantReviewComplete', (payload: any) => {
        const answer = payload?.reviewResult?.reviewAnswer;
        if (answer === 'GREEN') { setStatus('APPROVED'); setTimeout(handleKycApproved, 3500); }
        else setStatus('REJECTED');
      })
      .build();
    sdkInstanceRef.current.launch('#sumsub-websdk-container');
    setStatus('SDK_READY');
  }, [fetchKycToken, handleKycApproved, startPolling]);

  // ── Bootstrap KYC when entering KYC step ──────────────────────────────────
  useEffect(() => {
    if (step !== 'KYC') return;
    let cancelled = false;
    (async () => {
      const token = await fetchKycToken();
      if (!token || cancelled) return;
      if (window.snsWebSdk) { initSDK(token); return; }
      const script = document.createElement('script');
      script.src = SDN_SDK_URL;
      script.async = true;
      script.onload = () => { if (!cancelled) initSDK(token); };
      script.onerror = () => { if (!cancelled) { setErrorMsg('Não foi possível carregar o SDK.'); setStatus('ERROR'); } };
      document.head.appendChild(script);
    })();
    return () => { cancelled = true; if (pollRef.current) clearInterval(pollRef.current); };
  }, [step, fetchKycToken, initSDK]);

  // ── Status copy ────────────────────────────────────────────────────────────
  const statusMeta: Record<KycStatus, { icon: React.ReactNode; title: string; sub: string; color: string }> = {
    LOADING:      { icon: <Loader2 size={28} className="kyc-spin" />, title: 'Preparando verificação…', sub: 'Aguarde um instante.', color: '#00e5a3' },
    SDK_READY:    { icon: <Shield size={28} />, title: 'Verificação de Identidade', sub: 'Confirme sua identidade para liberar o cartão. Leva menos de 2 minutos.', color: '#00e5a3' },
    SUBMITTED:    { icon: <Clock size={28} />, title: 'Documentos enviados!', sub: 'Análise em andamento. Você será notificado automaticamente quando aprovado.', color: '#facc15' },
    UNDER_REVIEW: { icon: <Clock size={28} />, title: 'Em análise', sub: 'Nossa equipe está revisando seus documentos.', color: '#facc15' },
    APPROVED:     { icon: <CheckCircle size={40} />, title: 'Sua Identidade Foi Verificada! ✅', sub: 'Sua conta atende a todos os requisitos de segurança e compliance. Redirecionando para aceitação dos termos…', color: '#00e5a3' },
    REJECTED:     { icon: <XCircle size={28} />, title: 'Verificação reprovada', sub: 'Seus documentos não foram aceitos. Tente novamente com outros documentos.', color: '#ef4444' },
    ERROR:        { icon: <XCircle size={28} />, title: 'Erro de carregamento', sub: errorMsg || 'Ocorreu um erro ao carregar o KYC.', color: '#ef4444' },
  };

  const meta = statusMeta[status];
  const showSDKContainer = status === 'LOADING' || status === 'SDK_READY';

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 1: PROFILE (name + username)
  // ══════════════════════════════════════════════════════════════════════════
  if (step === 'PROFILE') {
    const nameParts = fullName.trim().split(' ').filter(Boolean);
    const nameValid = nameParts.length >= 2;
    const usernameClean = username.trim().toLowerCase().replace(/^@/, '');
    const usernameFormatValid = /^[a-zA-Z0-9_]{3,15}$/.test(usernameClean);
    const canSubmit = nameValid && usernameFormatValid && usernameAvailable !== false && !profileLoading;

    return (
      <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#050505 0%,#0a0a0a 50%,#060c0a 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', fontFamily: "'Inter','system-ui',sans-serif" }}>

        {/* Logo */}
        <img 
          src="https://id-preview--3cf84c80-9364-4ed2-8565-899d07c18cf6.lovable.app/__l5e/assets-v1/6136dd71-ae06-42f4-8c04-006623eae28e/shiftpay.png" 
          alt="ShiftPay" 
          style={{ width: '140px', height: 'auto', marginBottom: '40px', filter: 'invert(1)' }}
        />

        <div style={{ maxWidth: '400px', width: '100%' }}>
          {/* Header */}
          <div style={{ textAlign: 'center', marginBottom: '32px' }}>
            <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'rgba(0,229,163,0.08)', border: '1.5px solid rgba(0,229,163,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: '#00e5a3' }}>
              <User size={28} />
            </div>
            <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#fff', margin: '0 0 8px', letterSpacing: '-0.5px' }}>Crie seu perfil</h1>
            <p style={{ fontSize: '13px', color: '#666', margin: 0, lineHeight: 1.6 }}>
              Antes de verificar sua identidade, escolha como você quer ser chamado.
            </p>
          </div>

          {/* Full Name */}
          <div style={{ marginBottom: '16px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255,255,255,0.5)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Nome Completo
            </label>
            <input
              type="text"
              placeholder="Ex: Lucas Simões"
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              style={{ width: '100%', padding: '14px 16px', background: 'rgba(255,255,255,0.04)', border: `1px solid ${nameValid || !fullName ? 'rgba(255,255,255,0.1)' : 'rgba(239,68,68,0.4)'}`, borderRadius: '12px', color: '#fff', fontSize: '15px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', transition: 'border 0.2s' }}
              onFocus={e => e.target.style.borderColor = 'rgba(0,229,163,0.5)'}
              onBlur={e => e.target.style.borderColor = nameValid || !fullName ? 'rgba(255,255,255,0.1)' : 'rgba(239,68,68,0.4)'}
            />
            {fullName && !nameValid && (
              <p style={{ fontSize: '11px', color: '#ef4444', margin: '6px 0 0' }}>Insira nome e sobrenome.</p>
            )}
          </div>

          {/* Username */}
          <div style={{ marginBottom: '24px' }}>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255,255,255,0.5)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Username
            </label>
            <div style={{ position: 'relative' }}>
              <AtSign size={16} style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#555' }} />
              <input
                type="text"
                placeholder="seunome"
                value={username}
                onChange={e => { setUsername(e.target.value.toLowerCase().replace(/[^a-zA-Z0-9_]/g, '')); setUsernameAvailable(null); }}
                maxLength={15}
                style={{ width: '100%', padding: '14px 40px', background: 'rgba(255,255,255,0.04)', border: `1px solid ${usernameAvailable === false ? 'rgba(239,68,68,0.4)' : usernameAvailable === true ? 'rgba(0,229,163,0.4)' : 'rgba(255,255,255,0.1)'}`, borderRadius: '12px', color: '#fff', fontSize: '15px', fontFamily: 'inherit', outline: 'none', boxSizing: 'border-box', transition: 'border 0.2s' }}
              />
              {username.length >= 3 && (
                <div style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', fontSize: '12px', color: usernameAvailable === true ? '#00e5a3' : usernameAvailable === false ? '#ef4444' : '#555' }}>
                  {usernameAvailable === true ? '✓' : usernameAvailable === false ? '✗' : '…'}
                </div>
              )}
            </div>
            {username && usernameAvailable === false && (
              <p style={{ fontSize: '11px', color: '#ef4444', margin: '6px 0 0' }}>Username já em uso. Escolha outro.</p>
            )}
            {username && usernameAvailable === true && (
              <p style={{ fontSize: '11px', color: '#00e5a3', margin: '6px 0 0' }}>✓ Disponível!</p>
            )}
            {username && !usernameFormatValid && (
              <p style={{ fontSize: '11px', color: '#facc15', margin: '6px 0 0' }}>3-15 caracteres: letras, números ou _</p>
            )}
          </div>

          {/* Error */}
          {profileError && (
            <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '10px', padding: '12px', marginBottom: '16px', color: '#ef4444', fontSize: '12px' }}>
              {profileError}
            </div>
          )}

          {/* Submit */}
          <button
            onClick={handleSaveProfile}
            disabled={!canSubmit}
            style={{ width: '100%', padding: '16px', background: canSubmit ? 'linear-gradient(135deg,#00e5a3,#00b87c)' : 'rgba(255,255,255,0.06)', border: 'none', borderRadius: '14px', color: canSubmit ? '#000' : '#555', fontSize: '15px', fontWeight: 800, cursor: canSubmit ? 'pointer' : 'not-allowed', fontFamily: 'inherit', transition: 'all 0.2s', boxShadow: canSubmit ? '0 4px 20px rgba(0,229,163,0.25)' : 'none' }}
          >
            {profileLoading ? 'Salvando…' : 'Continuar →'}
          </button>

          {/* Progress dots */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '28px' }}>
            <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#00e5a3' }} />
            <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.15)' }} />
          </div>
          <p style={{ textAlign: 'center', fontSize: '11px', color: '#444', marginTop: '10px' }}>Passo 1 de 2 — Perfil</p>

          <button onClick={onLogout} style={{ display: 'block', margin: '20px auto 0', background: 'transparent', border: 'none', color: '#444', fontSize: '11px', cursor: 'pointer', textDecoration: 'underline' }}>
            Sair ({userEmail})
          </button>
        </div>

        <style>{`@keyframes kyc-spin { to { transform: rotate(360deg); } } .kyc-spin { animation: kyc-spin 1s linear infinite; }`}</style>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 3: USER AGREEMENTS
  // ══════════════════════════════════════════════════════════════════════════
  if (step === 'AGREEMENT') {
    const allChecked = checked1 && checked2 && checked3 && checked4 && checked5;

    const handleAccept = async () => {
      if (!allChecked) return;
      setAgreementSubmitting(true);
      try {
        localStorage.setItem(`shiftpay_agreements_accepted_${userId}`, 'true');
        onApproved();
      } catch (e) {
        console.error(e);
      } finally {
        setAgreementSubmitting(false);
      }
    };

    return (
      <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#050505 0%,#0a0a0a 50%,#060c0a 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', fontFamily: "'Inter','system-ui',sans-serif" }}>
        
        {/* Logo */}
        <img 
          src="https://id-preview--3cf84c80-9364-4ed2-8565-899d07c18cf6.lovable.app/__l5e/assets-v1/6136dd71-ae06-42f4-8c04-006623eae28e/shiftpay.png" 
          alt="ShiftPay" 
          style={{ width: '130px', height: 'auto', marginBottom: '32px', filter: 'invert(1)' }}
        />

        <div style={{ maxWidth: '460px', width: '100%', background: 'rgba(255,255,255,0.015)', border: '1px solid rgba(255,255,255,0.04)', borderRadius: '24px', padding: '32px 24px', boxShadow: '0 24px 64px rgba(0,0,0,0.5)', boxSizing: 'border-box' }}>
          <div style={{ textAlign: 'center', marginBottom: '24px' }}>
            <div style={{ width: '56px', height: '56px', borderRadius: '18px', background: 'rgba(0,229,163,0.08)', border: '1.5px solid rgba(0,229,163,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', color: '#00e5a3' }}>
              <CheckCircle size={26} />
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 800, color: '#fff', margin: '0 0 8px', letterSpacing: '-0.5px' }}>Contratos do Usuário</h1>
            <p style={{ fontSize: '12.5px', color: '#8c8e8d', margin: 0, lineHeight: 1.5 }}>
              Para finalizar a ativação da sua conta e emissão do Cartão ShiftPay, por favor leia e confirme o aceite dos termos abaixo:
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '24px' }}>
            {/* Agreement 1: E-Sign */}
            <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', transition: 'background 0.2s' }}>
              <input 
                type="checkbox" 
                checked={checked1} 
                onChange={e => setChecked1(e.target.checked)} 
                style={{ marginTop: '3px', accentColor: '#00e5a3', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                Aceito o <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('esign'); }} style={{ color: '#00e5a3', textDecoration: 'underline', fontWeight: 'bold' }}>Consentimento de Assinatura Eletrônica (E-Sign) da ShiftPay</span>.
              </span>
            </label>

            {/* Agreement 2: Card Terms + Issuer Privacy Policy */}
            <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', transition: 'background 0.2s' }}>
              <input 
                type="checkbox" 
                checked={checked2} 
                onChange={e => setChecked2(e.target.checked)} 
                style={{ marginTop: '3px', accentColor: '#00e5a3', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('card_terms'); }} style={{ color: '#00e5a3', textDecoration: 'underline', fontWeight: 'bold' }}>Termos do Cartão ShiftPay</span> e a <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('privacy'); }} style={{ color: '#00e5a3', textDecoration: 'underline', fontWeight: 'bold' }}>Política de Privacidade do Emissor</span>.
              </span>
            </label>

            {/* Agreement 3: Info Accuracy Certification */}
            <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', transition: 'background 0.2s' }}>
              <input 
                type="checkbox" 
                checked={checked3} 
                onChange={e => setChecked3(e.target.checked)} 
                style={{ marginTop: '3px', accentColor: '#00e5a3', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                Certifico que as informações fornecidas são precisas e que cumprirei todas as regras e requisitos relacionados ao meu <strong>Cartão ShiftPay Spend</strong>.
              </span>
            </label>

            {/* Agreement 4: Non-Solicitation Acknowledgment */}
            <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', transition: 'background 0.2s' }}>
              <input 
                type="checkbox" 
                checked={checked4} 
                onChange={e => setChecked4(e.target.checked)} 
                style={{ marginTop: '3px', accentColor: '#00e5a3', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                Reconheço que solicitar o <strong>Cartão ShiftPay Spend</strong> não constitui uma solicitação não autorizada.
              </span>
            </label>

            {/* Agreement 5: ShiftPay Platform Terms */}
            <label style={{ display: 'flex', gap: '12px', cursor: 'pointer', padding: '12px', background: 'rgba(255,255,255,0.01)', border: '1px solid rgba(255,255,255,0.03)', borderRadius: '14px', transition: 'background 0.2s' }}>
              <input 
                type="checkbox" 
                checked={checked5} 
                onChange={e => setChecked5(e.target.checked)} 
                style={{ marginTop: '3px', accentColor: '#00e5a3', cursor: 'pointer', width: '16px', height: '16px', flexShrink: 0 }}
              />
              <span style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', lineHeight: 1.5 }}>
                Aceito os <span onClick={(e) => { e.preventDefault(); e.stopPropagation(); setActiveModal('tos'); }} style={{ color: '#00e5a3', textDecoration: 'underline', fontWeight: 'bold' }}>Termos de Serviço da plataforma ShiftPay</span>.
              </span>
            </label>
          </div>

          <button
            onClick={handleAccept}
            disabled={!allChecked || agreementSubmitting}
            style={{ width: '100%', height: '50px', background: allChecked ? 'linear-gradient(135deg,#00e5a3,#00b87c)' : 'rgba(255,255,255,0.06)', border: 'none', borderRadius: '14px', color: allChecked ? '#000' : '#555', fontSize: '14px', fontWeight: 800, cursor: allChecked ? 'pointer' : 'not-allowed', transition: 'all 0.2s', boxShadow: allChecked ? '0 4px 20px rgba(0,229,163,0.25)' : 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            {agreementSubmitting ? 'Emitindo Cartão...' : 'Aceitar e Ativar Cartão ShiftPay →'}
          </button>

          <button onClick={onLogout} style={{ display: 'block', margin: '20px auto 0', background: 'transparent', border: 'none', color: '#555', fontSize: '11px', cursor: 'pointer', textDecoration: 'underline' }}>
            Sair ({userEmail})
          </button>
        </div>

        {/* Modal Overlay for Agreements */}
        {activeModal && (
          <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.85)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}>
            <div style={{
              width: '100%',
              maxWidth: '460px',
              height: '75vh',
              background: '#0c0c0c',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: '24px',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 20px 50px rgba(0,0,0,0.5)'
            }}>
              {/* Modal Header */}
              <div style={{
                padding: '18px 24px',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}>
                <span style={{ fontSize: '14px', fontWeight: 800, color: '#fff', letterSpacing: '0.02em', textTransform: 'uppercase' }}>
                  {activeModal === 'esign' && 'Assinatura Eletrônica'}
                  {activeModal === 'card_terms' && 'Termos do Cartão'}
                  {activeModal === 'privacy' && 'Privacidade do Emissor'}
                  {activeModal === 'tos' && 'Termos ShiftPay'}
                </span>
                <button 
                  onClick={() => setActiveModal(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'rgba(255,255,255,0.4)',
                    fontSize: '18px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    padding: '4px'
                  }}
                >
                  ✕
                </button>
              </div>

              {/* Modal Body */}
              <div style={{
                flex: 1,
                overflowY: 'auto',
                padding: '20px 24px',
                color: 'rgba(255,255,255,0.7)',
                fontSize: '12.5px',
                lineHeight: 1.6,
                whiteSpace: 'pre-wrap',
                textAlign: 'left',
                fontFamily: 'var(--font-sans)'
              }}>
                {activeModal === 'esign' && ESIGN_TEXT}
                {activeModal === 'card_terms' && CARD_TERMS_TEXT}
                {activeModal === 'privacy' && PRIVACY_TEXT}
                {activeModal === 'tos' && TOS_TEXT}
              </div>

              {/* Modal Footer */}
              <div style={{
                padding: '16px 24px',
                borderTop: '1px solid rgba(255,255,255,0.05)',
                display: 'flex',
                justifyContent: 'flex-end'
              }}>
                <button 
                  onClick={() => setActiveModal(null)}
                  style={{
                    padding: '10px 20px',
                    borderRadius: '12px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                    background: '#00e5a3',
                    border: 'none',
                    color: '#000',
                    cursor: 'pointer'
                  }}
                >
                  Fechar Contrato
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 2: KYC (Sumsub)
  // ══════════════════════════════════════════════════════════════════════════
  return (
    <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg,#050505 0%,#0a0a0a 50%,#060c0a 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', padding: '48px 24px 32px', fontFamily: "'Inter','system-ui',sans-serif" }}>

      <img 
        src="https://id-preview--3cf84c80-9364-4ed2-8565-899d07c18cf6.lovable.app/__l5e/assets-v1/6136dd71-ae06-42f4-8c04-006623eae28e/shiftpay.png" 
        alt="ShiftPay" 
        style={{ width: '130px', height: 'auto', marginBottom: '32px', filter: 'invert(1)' }}
      />

      <div style={{ maxWidth: '480px', width: '100%', textAlign: 'center', marginBottom: '28px' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '20px', background: `${meta.color}18`, border: `1.5px solid ${meta.color}40`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: meta.color }}>
          {meta.icon}
        </div>
        <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#fff', margin: '0 0 10px', letterSpacing: '-0.5px' }}>{meta.title}</h1>
        <p style={{ fontSize: '13px', color: '#8c8e8d', lineHeight: 1.6, margin: 0 }}>{meta.sub}</p>
      </div>

      {showSDKContainer && (
        <div
          ref={sdkRef}
          style={{ width: '100%', maxWidth: '480px', minHeight: '560px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '20px', overflow: 'hidden', position: 'relative', boxShadow: '0 24px 64px rgba(0,0,0,0.5)' }}
        >
          {status === 'LOADING' && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '16px' }}>
              <Loader2 size={36} className="kyc-spin" style={{ color: '#00e5a3' }} />
              <span style={{ fontSize: '12px', color: '#666' }}>Carregando Sumsub…</span>
            </div>
          )}
          <div id="sumsub-websdk-container" style={{ width: '100%', minHeight: '560px' }} />
        </div>
      )}

      {(status === 'REJECTED' || status === 'ERROR') && (
        <button
          onClick={() => { setStatus('LOADING'); fetchKycToken().then(t => t && initSDK(t)); }}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 28px', background: 'linear-gradient(135deg,#00e5a3,#00b87c)', border: 'none', borderRadius: '12px', color: '#000', fontWeight: 700, fontSize: '14px', cursor: 'pointer', marginTop: '24px' }}
        >
          <RefreshCw size={16} /> Tentar Novamente
        </button>
      )}

      {(status === 'SUBMITTED' || status === 'UNDER_REVIEW') && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', marginTop: '32px' }}>
          <Loader2 size={28} className="kyc-spin" style={{ color: '#facc15' }} />
          <span style={{ fontSize: '12px', color: '#666' }}>Verificando status automaticamente…</span>
        </div>
      )}

      {/* Progress dots */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: '6px', marginTop: '32px' }}>
        <div style={{ width: '8px', height: '4px', borderRadius: '2px', background: 'rgba(255,255,255,0.15)' }} />
        <div style={{ width: '24px', height: '4px', borderRadius: '2px', background: '#00e5a3' }} />
      </div>
      <p style={{ textAlign: 'center', fontSize: '11px', color: '#444', marginTop: '10px' }}>Passo 2 de 2 — Verificação de Identidade</p>

      {/* Bypass button hidden for compliance recording */}

      <button onClick={onLogout} style={{ marginTop: '16px', background: 'transparent', border: 'none', color: '#555', fontSize: '12px', cursor: 'pointer', textDecoration: 'underline' }}>
        Sair ({userEmail})
      </button>

      <style>{`@keyframes kyc-spin { to { transform: rotate(360deg); } } .kyc-spin { animation: kyc-spin 1s linear infinite; }`}</style>
    </div>
  );
};

export default KYCScreen;
