import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ShieldCheck,
  UserCheck,
  X,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { LEGAL_DOCUMENTS, type LegalDocument } from '../constants/legalAgreements';

export interface RainApplicationLink {
  url?: string;
  params?: Record<string, string | number | boolean | null | undefined>;
}

export interface RainUboApplication {
  id?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  applicationStatus?: string;
  applicationCompletionLink?: RainApplicationLink | string;
  applicationExternalVerificationLink?: RainApplicationLink | string;
}

export interface CreatedCorporateApplication {
  id: string;
  name?: string;
  applicationStatus?: string;
  applicationReason?: string;
  applicationCompletionLink?: RainApplicationLink | string;
  applicationExternalVerificationLink?: RainApplicationLink | string;
  ultimateBeneficialOwners?: RainUboApplication[];
  tronDepositAddress?: string;
}

export interface BusinessOnboardingPayload {
  companyInfo: {
    country: string;
    state: string;
    name: string;
    entityId: string;
    taxId: string;
    website: string;
  };
  companyAddress: {
    country: string;
    line1: string;
    line2: string;
    state: string;
    city: string;
    zip: string;
  };
  companyContact: {
    phone: string;
    email: string;
  };
  officer: {
    firstName: string;
    lastName: string;
    dob: string;
    issuingCountry: string;
    idType: string;
    idFile: string;
  };
  autoApproveSandbox: boolean;
}

interface BusinessOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultEmail?: string;
  submitting?: boolean;
  submitError?: string | null;
  onSubmitApplication: (payload: BusinessOnboardingPayload) => Promise<CreatedCorporateApplication>;
  onRefreshApplication: (companyId: string) => Promise<CreatedCorporateApplication>;
  onFinalize: (companyId: string, payload: BusinessOnboardingPayload) => Promise<void> | void;
}

function buildRainSignedUrl(linkObj?: RainApplicationLink | string): string {
  if (!linkObj) return '';
  if (typeof linkObj === 'string') {
    return linkObj.startsWith('http') ? linkObj : '';
  }
  if (typeof linkObj === 'object' && typeof linkObj.url === 'string' && linkObj.url.startsWith('http')) {
    try {
      const u = new URL(linkObj.url);
      if (linkObj.params && typeof linkObj.params === 'object') {
        for (const [k, v] of Object.entries(linkObj.params)) {
          if (v !== undefined && v !== null && String(v) !== '') {
            u.searchParams.set(k, String(v));
          }
        }
      }
      return u.toString();
    } catch {
      const qs = linkObj.params
        ? Object.entries(linkObj.params)
            .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
            .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
            .join('&')
        : '';
      return qs ? `${linkObj.url}${linkObj.url.includes('?') ? '&' : '?'}${qs}` : linkObj.url;
    }
  }
  return '';
}

function getStatusBadgeStyle(status?: string): { label: string; bg: string; color: string; border: string } {
  const s = String(status || 'pending').toLowerCase();
  if (s === 'approved') {
    return {
      label: 'approved',
      bg: 'rgba(16, 185, 129, 0.16)',
      color: '#34D399',
      border: '1px solid rgba(16, 185, 129, 0.35)',
    };
  }
  if (s === 'denied' || s === 'rejected' || s === 'canceled' || s === 'cancelled') {
    return {
      label: status || s,
      bg: 'rgba(239, 68, 68, 0.16)',
      color: '#FCA5A5',
      border: '1px solid rgba(239, 68, 68, 0.35)',
    };
  }
  return {
    label: status || 'needsVerification',
    bg: 'rgba(245, 158, 11, 0.16)',
    color: '#FBBF24',
    border: '1px solid rgba(245, 158, 11, 0.35)',
  };
}

type Step =
  | 'welcome'
  | 'company_info'
  | 'company_address'
  | 'company_contact'
  | 'officer'
  | 'documents'
  | 'submitted'
  | 'terms'
  | 'congratulations';

const SIDEBAR_STEPS: { id: Step; label: string }[] = [
  { id: 'company_info', label: 'Company Info' },
  { id: 'company_address', label: 'Company Address' },
  { id: 'company_contact', label: 'Company Contact Details' },
  { id: 'officer', label: 'Add Business Officer / UBO' },
  { id: 'documents', label: 'Rain / Sumsub Verification' },
];

const inputStyle: React.CSSProperties = {
  width: '100%',
  background: '#1C1C1F',
  border: '1px solid rgba(255, 255, 255, 0.1)',
  borderRadius: '12px',
  padding: '10px 14px',
  fontSize: '13.5px',
  color: '#FAFAFA',
  outline: 'none',
  boxSizing: 'border-box',
};

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '12px',
  color: '#A1A1AA',
  marginBottom: '6px',
  fontWeight: 500,
};

const EMBER = '#FF6B2B';

export const BusinessOnboardingModal: React.FC<BusinessOnboardingModalProps> = ({
  isOpen,
  onClose,
  defaultEmail,
  submitting = false,
  submitError = null,
  onSubmitApplication,
  onRefreshApplication,
  onFinalize,
}) => {
  const [step, setStep] = useState<Step>('welcome');

  const [companyInfo, setCompanyInfo] = useState({
    country: 'Brazil',
    state: 'São Paulo',
    name: 'KorePay Tecnologia Ltda',
    entityId: '35240819283',
    taxId: '45.123.456/0001-89',
    website: 'https://korepay.us.com',
  });

  const [companyAddress, setCompanyAddress] = useState({
    country: 'Brazil',
    line1: 'Av. Paulista, 1374',
    line2: 'Suite 1100',
    state: 'SP',
    city: 'São Paulo',
    zip: '01310-100',
  });

  const [companyContact, setCompanyContact] = useState({
    phone: '+55 11 98765-4321',
    email: 'finance@korepay.us.com',
  });

  const [autoApproveSandbox, setAutoApproveSandbox] = useState(false);
  const [createdApp, setCreatedApp] = useState<CreatedCorporateApplication | null>(null);
  const [creatingApp, setCreatingApp] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [copiedUrlKey, setCopiedUrlKey] = useState<string | null>(null);
  const [openedLinks, setOpenedLinks] = useState<{ company: boolean; ubos: Record<string, boolean> }>({
    company: false,
    ubos: {},
  });

  const [officer, setOfficer] = useState({
    firstName: 'Lucas',
    lastName: 'Simões',
    dob: '1992-05-14',
    issuingCountry: 'Brazil',
    idType: 'Passport',
    idFile: 'passport_lucas.pdf',
  });

  const [termsAccepted, setTermsAccepted] = useState({
    esign: false,
    cardTerms: false,
    accuracy: false,
    noSolicitation: false,
  });
  const [localError, setLocalError] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState<LegalDocument | null>(null);

  const openDocument = (e: React.MouseEvent, id: LegalDocument['id']) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveDoc(LEGAL_DOCUMENTS[id]);
  };

  const copySignedUrl = (key: string, url: string) => {
    if (!url) return;
    navigator.clipboard.writeText(url);
    setCopiedUrlKey(key);
    setTimeout(() => setCopiedUrlKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const handleSubmitCorporateApp = async () => {
    if (createdApp?.id) {
      setStep('documents');
      return;
    }
    setCreatingApp(true);
    setLocalError(null);
    try {
      const app = await onSubmitApplication({
        companyInfo,
        companyAddress,
        companyContact,
        officer,
        autoApproveSandbox,
      });
      setCreatedApp(app);
      setStep('documents');
    } catch (err: any) {
      setLocalError(err?.message || 'Failed to submit corporate application to Rain.');
    } finally {
      setCreatingApp(false);
    }
  };

  const handleRefreshLiveStatus = async () => {
    if (!createdApp?.id) return;
    setRefreshingStatus(true);
    setLocalError(null);
    try {
      const updated = await onRefreshApplication(createdApp.id);
      setCreatedApp((prev) => (prev ? { ...prev, ...updated } : updated));
    } catch (err: any) {
      setLocalError(err?.message || 'Failed to fetch application status from Rain.');
    } finally {
      setRefreshingStatus(false);
    }
  };

  const linkBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    padding: 0,
    margin: 0,
    color: '#FF8547',
    fontWeight: 600,
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    cursor: 'pointer',
    font: 'inherit',
  };

  useEffect(() => {
    if (!isOpen) return;
    setStep('welcome');
    setLocalError(null);
    setCreatedApp(null);
    setCreatingApp(false);
    setRefreshingStatus(false);
    setCopiedUrlKey(null);
    setOpenedLinks({ company: false, ubos: {} });
    setTermsAccepted({ esign: false, cardTerms: false, accuracy: false, noSolicitation: false });
    if (defaultEmail) {
      setCompanyContact((prev) => ({ ...prev, email: defaultEmail }));
    }
  }, [isOpen, defaultEmail]);

  if (!isOpen) return null;

  const currentSidebarIndex = SIDEBAR_STEPS.findIndex((s) => s.id === step);

  const allTermsChecked =
    termsAccepted.esign &&
    termsAccepted.cardTerms &&
    termsAccepted.accuracy &&
    termsAccepted.noSolicitation;

  const companyKybUrl = buildRainSignedUrl(
    createdApp?.applicationCompletionLink || createdApp?.applicationExternalVerificationLink
  );
  const companyAppStatus = String(createdApp?.applicationStatus || '').toLowerCase();
  const companyStatusBadge = getStatusBadgeStyle(createdApp?.applicationStatus);
  const uboList: RainUboApplication[] =
    Array.isArray(createdApp?.ultimateBeneficialOwners) && createdApp.ultimateBeneficialOwners.length > 0
      ? createdApp.ultimateBeneficialOwners
      : [
          {
            id: 'primary-ubo',
            firstName: officer.firstName,
            lastName: officer.lastName,
            applicationStatus: companyAppStatus === 'approved' ? 'approved' : 'needsVerification',
          },
        ];

  const renderSandboxModeToggle = (compact = false) => (
    <div
      style={{
        background: '#18181C',
        border: '1px solid rgba(255,255,255,0.09)',
        borderRadius: compact ? '14px' : '16px',
        padding: compact ? '12px' : '14px',
        textAlign: 'left',
        marginBottom: compact ? '0' : '22px',
      }}
    >
      <div
        style={{
          fontSize: '11px',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          color: '#A1A1AA',
          marginBottom: '8px',
        }}
      >
        Rain Sandbox Mode
      </div>
      <div
        className="biz-kyb-mode-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '8px',
        }}
      >
        <button
          type="button"
          disabled={Boolean(createdApp)}
          onClick={() => setAutoApproveSandbox(false)}
          className="biz-kyb-btn"
          style={{
            padding: '10px 12px',
            borderRadius: '11px',
            textAlign: 'left',
            cursor: createdApp ? 'not-allowed' : 'pointer',
            border: !autoApproveSandbox
              ? '1px solid rgba(255, 107, 43, 0.55)'
              : '1px solid rgba(255,255,255,0.08)',
            background: !autoApproveSandbox ? 'rgba(255, 107, 43, 0.14)' : '#121215',
            color: '#FAFAFA',
            opacity: createdApp && autoApproveSandbox ? 0.5 : 1,
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: !autoApproveSandbox ? '#FF9E75' : '#E4E4E7' }}>
            Live Rain / Sumsub Flow
          </div>
          <div style={{ fontSize: '11px', color: '#8C929C', marginTop: '2px', lineHeight: 1.35 }}>
            No &quot;Approved&quot; suffix — generates real (/kyb + UBO) links
          </div>
        </button>

        <button
          type="button"
          disabled={Boolean(createdApp)}
          onClick={() => setAutoApproveSandbox(true)}
          className="biz-kyb-btn"
          style={{
            padding: '10px 12px',
            borderRadius: '11px',
            textAlign: 'left',
            cursor: createdApp ? 'not-allowed' : 'pointer',
            border: autoApproveSandbox
              ? '1px solid rgba(16, 185, 129, 0.5)'
              : '1px solid rgba(255,255,255,0.08)',
            background: autoApproveSandbox ? 'rgba(16, 185, 129, 0.14)' : '#121215',
            color: '#FAFAFA',
            opacity: createdApp && !autoApproveSandbox ? 0.5 : 1,
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: autoApproveSandbox ? '#6EE7B7' : '#E4E4E7' }}>
            Instant Sandbox Approval
          </div>
          <div style={{ fontSize: '11px', color: '#8C929C', marginTop: '2px', lineHeight: 1.35 }}>
            Appends &quot;Approved&quot; — instant approval for VA &amp; card testing
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="biz-kyb-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2100,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.84)',
        backdropFilter: 'blur(10px)',
        padding: '24px 16px',
        overflowY: 'auto',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .biz-kyb-mobile-stepper { display: none; }
        .biz-kyb-input { width: 100%; box-sizing: border-box; }
        @media (max-width: 720px) {
          .biz-kyb-backdrop { padding: 8px !important; }
          .biz-kyb-shell { border-radius: 18px !important; }
          .biz-kyb-topbar { padding: 12px 14px !important; }
          .biz-kyb-sidebar { display: none !important; }
          .biz-kyb-mobile-stepper { display: block !important; width: 100%; padding: 12px 16px; background: #16161A; border-bottom: 1px solid rgba(255,255,255,0.08); box-sizing: border-box; }
          .biz-kyb-form-pane { padding: 18px 16px 20px !important; flex: 1 1 100% !important; min-width: 0 !important; }
          .biz-kyb-center-pane { padding: 26px 18px !important; }
          .biz-kyb-terms-pane { padding: 20px 16px !important; }
          .biz-kyb-grid-2 { grid-template-columns: 1fr !important; }
          .biz-kyb-span-2 { grid-column: span 1 !important; }
          .biz-kyb-mode-grid { grid-template-columns: 1fr !important; }
          .biz-kyb-input { font-size: 16px !important; min-height: 44px !important; }
          .biz-kyb-btn { min-height: 44px !important; }
          .biz-kyb-footer-actions { flex-direction: column-reverse !important; align-items: stretch !important; gap: 10px !important; }
          .biz-kyb-footer-actions > button { width: 100% !important; justify-content: center !important; }
        }
        @media (max-width: 420px) {
          .biz-kyb-badge-pill { display: none !important; }
        }
      `}</style>
      <div
        className="biz-kyb-shell"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: '900px',
          margin: 'auto',
          background: '#111114',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '24px',
          boxShadow: '0 28px 70px rgba(0, 0, 0, 0.75)',
          overflow: 'hidden',
          color: '#FAFAFA',
        }}
      >
        {/* Top bar */}
        <div
          className="biz-kyb-topbar"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 24px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: '#16161A',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '10px',
                background: 'rgba(255, 107, 43, 0.18)',
                border: '1px solid rgba(255, 107, 43, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Building2 size={16} color="#FF854F" />
            </div>
            <span style={{ fontSize: '14px', fontWeight: 700 }}>KorePay Business</span>
            <span
              className="biz-kyb-badge-pill"
              style={{
                fontSize: '11px',
                padding: '2px 9px',
                borderRadius: '999px',
                background: 'rgba(255, 107, 43, 0.16)',
                color: '#FF9E75',
                border: '1px solid rgba(255, 107, 43, 0.35)',
                fontWeight: 600,
              }}
            >
              KYB Onboarding Flow
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close modal"
            style={{
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#A1A1AA',
              cursor: 'pointer',
              padding: '7px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Welcome Screen */}
        {step === 'welcome' && (
          <div className="biz-kyb-center-pane" style={{ padding: '44px 32px', textAlign: 'center', maxWidth: '540px', margin: '0 auto' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '18px',
                background: 'rgba(255, 107, 43, 0.15)',
                border: '1px solid rgba(255, 107, 43, 0.32)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px',
              }}
            >
              <ShieldCheck size={32} color="#FF854F" />
            </div>
            <h2 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '12px' }}>
              Business Verification
            </h2>
            <p style={{ fontSize: '14px', color: '#A1A1AA', marginBottom: '22px', lineHeight: 1.6 }}>
              Complete your company verification to unlock USD Virtual Accounts (ACH & Wire),
              corporate cards, and team treasury management.
            </p>
            <div
              style={{
                background: '#18181C',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '16px',
                padding: '16px',
                textAlign: 'left',
                marginBottom: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                fontSize: '13px',
                color: '#E4E4E7',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} color={EMBER} />
                <span>Company registration & tax details (EIN / CNPJ)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} color={EMBER} />
                <span>Business officer / UBO details</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={16} color={EMBER} />
                <span>Hosted Rain / Sumsub verification links & Card Terms consent</span>
              </div>
            </div>

            {renderSandboxModeToggle(false)}

            <button
              onClick={() => setStep('company_info')}
              className="biz-kyb-btn"
              style={{
                width: '100%',
                padding: '14px 24px',
                borderRadius: '14px',
                background: EMBER,
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 700,
                fontSize: '14px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
              }}
            >
              Get Started <ArrowRight size={16} />
            </button>
          </div>
        )}

        {/* 2-Column Form Steps */}
        {currentSidebarIndex !== -1 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '500px' }}>
            {/* Mobile Top Stepper */}
            <div className="biz-kyb-mobile-stepper">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#FF9E75' }}>
                  Step {currentSidebarIndex + 1} of {SIDEBAR_STEPS.length}
                </span>
                <span style={{ fontSize: '12px', color: '#E4E4E7', fontWeight: 600 }}>
                  {SIDEBAR_STEPS[currentSidebarIndex]?.label}
                </span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${SIDEBAR_STEPS.length}, 1fr)`, gap: '6px' }}>
                {SIDEBAR_STEPS.map((s, idx) => (
                  <div
                    key={s.id}
                    style={{
                      height: '4px',
                      borderRadius: '999px',
                      background:
                        idx < currentSidebarIndex
                          ? '#34D399'
                          : idx === currentSidebarIndex
                          ? EMBER
                          : 'rgba(255,255,255,0.12)',
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Left Sidebar (Desktop) */}
            <div
              className="biz-kyb-sidebar"
              style={{
                flex: '1 1 240px',
                maxWidth: '280px',
                background: '#16161A',
                borderRight: '1px solid rgba(255,255,255,0.08)',
                padding: '24px',
              }}
            >
              <p
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: '#71717A',
                  marginBottom: '16px',
                }}
              >
                Verification Steps
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {SIDEBAR_STEPS.map((s, idx) => {
                  const isActive = s.id === step;
                  const isDone = idx < currentSidebarIndex;
                  const lockedDocs = s.id === 'documents' && !createdApp;
                  return (
                    <button
                      key={s.id}
                      disabled={lockedDocs && step !== 'officer'}
                      onClick={() => {
                        if (s.id === 'documents' && !createdApp) {
                          if (step === 'officer') handleSubmitCorporateApp();
                          return;
                        }
                        setStep(s.id);
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '12px',
                        textAlign: 'left',
                        fontSize: '13px',
                        cursor: lockedDocs && step !== 'officer' ? 'not-allowed' : 'pointer',
                        opacity: lockedDocs && step !== 'officer' ? 0.5 : 1,
                        background: isActive ? 'rgba(255, 107, 43, 0.16)' : 'transparent',
                        color: isActive ? '#FF9E75' : isDone ? '#34D399' : '#A1A1AA',
                        border: isActive ? '1px solid rgba(255, 107, 43, 0.38)' : '1px solid transparent',
                        fontWeight: isActive ? 600 : 400,
                      }}
                    >
                      <div
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '999px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          flexShrink: 0,
                          background: isActive
                            ? EMBER
                            : isDone
                            ? 'rgba(16, 185, 129, 0.2)'
                            : 'rgba(255,255,255,0.08)',
                          color: isActive ? '#FFFFFF' : isDone ? '#34D399' : '#A1A1AA',
                        }}
                      >
                        {isDone ? <Check size={13} /> : idx + 1}
                      </div>
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Form Content */}
            <div
              className="biz-kyb-form-pane"
              style={{
                flex: '2 1 400px',
                padding: '28px 32px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                minWidth: 0,
              }}
            >
              <div>
                {step === 'company_info' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div>
                      <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Company Info</h3>
                      <p style={{ fontSize: '12px', color: '#A1A1AA', marginTop: '4px' }}>
                        Provide your legal entity details as registered.
                      </p>
                    </div>
                    <div className="biz-kyb-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>
                      <div>
                        <label style={labelStyle}>Country</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.country}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, country: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>State / Region</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.state}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, state: e.target.value })}
                        />
                      </div>
                      <div className="biz-kyb-span-2" style={{ gridColumn: 'span 2' }}>
                        <label style={labelStyle}>Business Name</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.name}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Registration Number (NIRE / Entity ID)</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.entityId}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, entityId: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Tax ID (CNPJ / EIN)</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.taxId}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, taxId: e.target.value })}
                        />
                      </div>
                      <div className="biz-kyb-span-2" style={{ gridColumn: 'span 2' }}>
                        <label style={labelStyle}>Website</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyInfo.website}
                          onChange={(e) => setCompanyInfo({ ...companyInfo, website: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {step === 'company_address' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div>
                      <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Company Address</h3>
                      <p style={{ fontSize: '12px', color: '#A1A1AA', marginTop: '4px' }}>
                        Registered physical address of the business.
                      </p>
                    </div>
                    <div className="biz-kyb-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>
                      <div className="biz-kyb-span-2" style={{ gridColumn: 'span 2' }}>
                        <label style={labelStyle}>Country</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyAddress.country}
                          onChange={(e) => setCompanyAddress({ ...companyAddress, country: e.target.value })}
                        />
                      </div>
                      <div className="biz-kyb-span-2" style={{ gridColumn: 'span 2' }}>
                        <label style={labelStyle}>Address Line 1</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyAddress.line1}
                          onChange={(e) => setCompanyAddress({ ...companyAddress, line1: e.target.value })}
                        />
                      </div>
                      <div className="biz-kyb-span-2" style={{ gridColumn: 'span 2' }}>
                        <label style={labelStyle}>Address Line 2 (Optional)</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyAddress.line2}
                          onChange={(e) => setCompanyAddress({ ...companyAddress, line2: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>City</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={companyAddress.city}
                          onChange={(e) => setCompanyAddress({ ...companyAddress, city: e.target.value })}
                        />
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                        <div>
                          <label style={labelStyle}>State</label>
                          <input
                            className="biz-kyb-input"
                            style={inputStyle}
                            value={companyAddress.state}
                            onChange={(e) => setCompanyAddress({ ...companyAddress, state: e.target.value })}
                          />
                        </div>
                        <div>
                          <label style={labelStyle}>Postal Code (CEP)</label>
                          <input
                            className="biz-kyb-input"
                            style={inputStyle}
                            value={companyAddress.zip}
                            onChange={(e) => setCompanyAddress({ ...companyAddress, zip: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {step === 'company_contact' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div>
                      <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>Company Contact Details</h3>
                      <p style={{ fontSize: '12px', color: '#A1A1AA', marginTop: '4px' }}>
                        Primary contact information for compliance and account notices.
                      </p>
                    </div>
                    <div>
                      <label style={labelStyle}>Phone Number</label>
                      <input
                        className="biz-kyb-input"
                        style={inputStyle}
                        value={companyContact.phone}
                        onChange={(e) => setCompanyContact({ ...companyContact, phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Corporate Email</label>
                      <input
                        type="email"
                        className="biz-kyb-input"
                        style={inputStyle}
                        value={companyContact.email}
                        onChange={(e) => setCompanyContact({ ...companyContact, email: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {step === 'officer' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div>
                      <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                        Add Business Officer / UBO
                      </h3>
                      <p style={{ fontSize: '12px', color: '#A1A1AA', marginTop: '4px' }}>
                        Details of the authorized representative & ultimate beneficial owner sent to Rain API.
                      </p>
                    </div>
                    <div className="biz-kyb-grid-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>
                      <div>
                        <label style={labelStyle}>First Name</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={officer.firstName}
                          onChange={(e) => setOfficer({ ...officer, firstName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Last Name</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={officer.lastName}
                          onChange={(e) => setOfficer({ ...officer, lastName: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>Date of Birth</label>
                        <input
                          type="date"
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={officer.dob}
                          onChange={(e) => setOfficer({ ...officer, dob: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>ID Issuing Country</label>
                        <input
                          className="biz-kyb-input"
                          style={inputStyle}
                          value={officer.issuingCountry}
                          onChange={(e) => setOfficer({ ...officer, issuingCountry: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={labelStyle}>ID Type</label>
                        <select
                          className="biz-kyb-input"
                          style={{ ...inputStyle, background: '#1C1C1F' }}
                          value={officer.idType}
                          onChange={(e) => setOfficer({ ...officer, idType: e.target.value })}
                        >
                          <option value="Passport">Passport</option>
                          <option value="Driver License">Driver License</option>
                          <option value="National ID">National ID</option>
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>Creation Mode</label>
                        <div
                          style={{
                            ...inputStyle,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            color: autoApproveSandbox ? '#6EE7B7' : '#FF9E75',
                          }}
                        >
                          <span>{autoApproveSandbox ? 'Instant Sandbox' : 'Live Rain / Sumsub Links'}</span>
                          <UserCheck size={16} color={autoApproveSandbox ? '#34D399' : '#FF854F'} />
                        </div>
                      </div>
                    </div>

                    {renderSandboxModeToggle(true)}
                  </div>
                )}

                {step === 'documents' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <h3 style={{ fontSize: '18px', fontWeight: 700, margin: 0 }}>
                          Rain / Sumsub Verification
                        </h3>
                        <p style={{ fontSize: '12px', color: '#A1A1AA', marginTop: '4px', lineHeight: 1.45, marginBottom: 0 }}>
                          Live signed links returned by <code style={{ color: '#FF9E75' }}>POST /issuing/applications/company</code>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRefreshLiveStatus}
                        disabled={refreshingStatus || !createdApp?.id}
                        className="biz-kyb-btn"
                        style={{
                          padding: '8px 12px',
                          borderRadius: '10px',
                          background: 'rgba(255,255,255,0.06)',
                          border: '1px solid rgba(255,255,255,0.14)',
                          color: '#FAFAFA',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: refreshingStatus ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          flexShrink: 0,
                        }}
                      >
                        <RefreshCw size={13} className={refreshingStatus ? 'spin' : undefined} />
                        Refresh Status
                      </button>
                    </div>

                    {/* Top Status Strip */}
                    {createdApp && (
                      <div
                        style={{
                          padding: '11px 14px',
                          borderRadius: '12px',
                          background: '#18181C',
                          border: '1px solid rgba(255,255,255,0.09)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#FAFAFA' }}>
                            {createdApp.name || companyInfo.name}
                          </div>
                          <div style={{ fontSize: '11px', color: '#71717A', fontFamily: 'monospace', marginTop: '2px' }}>
                            Company ID: {createdApp.id.slice(0, 18)}...
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '999px',
                            background: companyStatusBadge.bg,
                            color: companyStatusBadge.color,
                            border: companyStatusBadge.border,
                          }}
                        >
                          {companyStatusBadge.label}
                        </span>
                      </div>
                    )}

                    {/* 1. Company KYB Link */}
                    <div
                      style={{
                        padding: '15px',
                        borderRadius: '14px',
                        background: 'rgba(255, 107, 43, 0.08)',
                        border: '1px solid rgba(255, 107, 43, 0.28)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '10px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '13px', fontWeight: 600 }}>1. Company KYB Link (/kyb)</span>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: companyAppStatus === 'approved' ? '#34D399' : companyKybUrl ? '#FF9E75' : '#FBBF24',
                          }}
                        >
                          {companyAppStatus === 'approved'
                            ? 'Approved'
                            : companyKybUrl
                            ? 'Live link ready'
                            : companyStatusBadge.label}
                        </span>
                      </div>
                      <p style={{ fontSize: '12px', color: '#A1A1AA', margin: 0, lineHeight: 1.45 }}>
                        Opens the hosted Rain/Sumsub flow (/kyb) to upload corporate formation documents.
                      </p>

                      {companyAppStatus === 'approved' ? (
                        <div
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            color: '#6EE7B7',
                          }}
                        >
                          <Check size={14} /> Company KYB automatically approved in Sandbox
                        </div>
                      ) : companyKybUrl ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            onClick={() => {
                              window.open(companyKybUrl, '_blank', 'noopener,noreferrer');
                              setOpenedLinks((prev) => ({ ...prev, company: true }));
                            }}
                            className="biz-kyb-btn"
                            style={{
                              padding: '9px 14px',
                              borderRadius: '10px',
                              background: openedLinks.company ? 'rgba(16, 185, 129, 0.2)' : EMBER,
                              color: openedLinks.company ? '#6EE7B7' : '#FFFFFF',
                              border: openedLinks.company ? '1px solid rgba(16, 185, 129, 0.35)' : 'none',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <ExternalLink size={13} />
                            {openedLinks.company ? 'Reopen KYB Link (/kyb)' : 'Open Company KYB Link (/kyb)'}
                          </button>
                          <button
                            type="button"
                            onClick={() => copySignedUrl('company-kyb', companyKybUrl)}
                            className="biz-kyb-btn"
                            style={{
                              padding: '9px 12px',
                              borderRadius: '10px',
                              background: 'rgba(255,255,255,0.07)',
                              border: '1px solid rgba(255,255,255,0.14)',
                              color: copiedUrlKey === 'company-kyb' ? '#6EE7B7' : '#E4E4E7',
                              fontSize: '12px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            {copiedUrlKey === 'company-kyb' ? <Check size={13} /> : <Copy size={13} />}
                            {copiedUrlKey === 'company-kyb' ? 'Copied' : 'Copy URL'}
                          </button>
                        </div>
                      ) : (
                        <div style={{ fontSize: '12px', color: '#FBBF24', lineHeight: 1.45 }}>
                          Current Rain status: <strong>{companyStatusBadge.label}</strong>. If the link is still being provisioned by Rain, click <strong>Refresh Status</strong> above.
                        </div>
                      )}
                    </div>

                    {/* 2. UBO Verification List */}
                    {uboList.map((ubo, idx) => {
                      const uboId = ubo.id || `ubo-${idx}`;
                      const uboName = `${ubo.firstName || officer.firstName} ${ubo.lastName || officer.lastName}`.trim();
                      const uboStatusLower = String(ubo.applicationStatus || '').toLowerCase();
                      const uboBadge = getStatusBadgeStyle(ubo.applicationStatus);
                      const uboUrl = buildRainSignedUrl(
                        ubo.applicationCompletionLink || ubo.applicationExternalVerificationLink
                      );
                      const wasOpened = Boolean(openedLinks.ubos[uboId]);

                      return (
                        <div
                          key={uboId}
                          style={{
                            padding: '15px',
                            borderRadius: '14px',
                            background: '#18181C',
                            border: '1px solid rgba(255, 255, 255, 0.09)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '10px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span style={{ fontSize: '13px', fontWeight: 600 }}>
                              2.{uboList.length > 1 ? `${idx + 1}` : ''} UBO Verification ({uboName})
                            </span>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '11px', color: '#34D399', fontWeight: 600 }}>
                                No selfie required
                              </span>
                              <span
                                style={{
                                  fontSize: '10.5px',
                                  fontWeight: 700,
                                  padding: '2px 8px',
                                  borderRadius: '999px',
                                  background: uboBadge.bg,
                                  color: uboBadge.color,
                                  border: uboBadge.border,
                                }}
                              >
                                {uboBadge.label}
                              </span>
                            </div>
                          </div>
                          <p style={{ fontSize: '12px', color: '#A1A1AA', margin: 0, lineHeight: 1.45 }}>
                            Each UBO submits their identity document via their individual{' '}
                            <code style={{ color: '#FF9E75' }}>applicationCompletionLink</code>.
                          </p>

                          {uboStatusLower === 'approved' ? (
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '12.5px',
                                fontWeight: 600,
                                color: '#6EE7B7',
                              }}
                            >
                              <Check size={14} /> UBO approved
                            </div>
                          ) : uboUrl ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                onClick={() => {
                                  window.open(uboUrl, '_blank', 'noopener,noreferrer');
                                  setOpenedLinks((prev) => ({
                                    ...prev,
                                    ubos: { ...prev.ubos, [uboId]: true },
                                  }));
                                }}
                                className="biz-kyb-btn"
                                style={{
                                  padding: '9px 14px',
                                  borderRadius: '10px',
                                  background: wasOpened ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.08)',
                                  color: wasOpened ? '#6EE7B7' : '#FFFFFF',
                                  border: wasOpened
                                    ? '1px solid rgba(16, 185, 129, 0.35)'
                                    : '1px solid rgba(255,255,255,0.14)',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '6px',
                                }}
                              >
                                <ExternalLink size={13} />
                                {wasOpened ? 'Reopen UBO Verification' : 'Open UBO Verification'}
                              </button>
                              <button
                                type="button"
                                onClick={() => copySignedUrl(`ubo-${uboId}`, uboUrl)}
                                className="biz-kyb-btn"
                                style={{
                                  padding: '9px 12px',
                                  borderRadius: '10px',
                                  background: 'rgba(255,255,255,0.05)',
                                  border: '1px solid rgba(255,255,255,0.12)',
                                  color: copiedUrlKey === `ubo-${uboId}` ? '#6EE7B7' : '#E4E4E7',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                }}
                              >
                                {copiedUrlKey === `ubo-${uboId}` ? <Check size={13} /> : <Copy size={13} />}
                                {copiedUrlKey === `ubo-${uboId}` ? 'Copied' : 'Copy URL'}
                              </button>
                            </div>
                          ) : (
                            <div style={{ fontSize: '12px', color: '#A1A1AA' }}>
                              UBO status: <strong>{ubo.applicationStatus || 'pending'}</strong> (no pending link).
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {(localError || submitError) && (
                  <div
                    style={{
                      marginTop: '14px',
                      padding: '10px 14px',
                      borderRadius: '12px',
                      background: 'rgba(239, 68, 68, 0.14)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      color: '#FCA5A5',
                      fontSize: '12.5px',
                      lineHeight: 1.45,
                    }}
                  >
                    {localError || submitError}
                  </div>
                )}
              </div>

              {/* Footer Navigation */}
              <div
                className="biz-kyb-footer-actions"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: '20px',
                  marginTop: '24px',
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                }}
              >
                <button
                  type="button"
                  disabled={creatingApp}
                  onClick={() => {
                    setLocalError(null);
                    if (currentSidebarIndex === 0) setStep('welcome');
                    else setStep(SIDEBAR_STEPS[currentSidebarIndex - 1].id);
                  }}
                  className="biz-kyb-btn"
                  style={{
                    padding: '10px 16px',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.06)',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255,255,255,0.1)',
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: creatingApp ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <ArrowLeft size={15} /> Back
                </button>
                <button
                  type="button"
                  disabled={creatingApp}
                  onClick={() => {
                    setLocalError(null);
                    if (step === 'officer') {
                      handleSubmitCorporateApp();
                    } else if (currentSidebarIndex < SIDEBAR_STEPS.length - 1) {
                      setStep(SIDEBAR_STEPS[currentSidebarIndex + 1].id);
                    } else {
                      setStep('submitted');
                    }
                  }}
                  className="biz-kyb-btn"
                  style={{
                    padding: '10px 22px',
                    borderRadius: '12px',
                    background: EMBER,
                    color: '#FFFFFF',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: creatingApp ? 'wait' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  {creatingApp ? (
                    <>
                      <Loader2 size={15} className="spin" /> Submitting to Rain...
                    </>
                  ) : step === 'officer' ? (
                    <>
                      {createdApp ? 'View Rain / Sumsub Links' : 'Submit & Generate Links'} <ArrowRight size={15} />
                    </>
                  ) : currentSidebarIndex === SIDEBAR_STEPS.length - 1 ? (
                    <>
                      Continue to Terms <ArrowRight size={15} />
                    </>
                  ) : (
                    <>
                      Continue <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Submitted Screen */}
        {step === 'submitted' && (
          <div className="biz-kyb-center-pane" style={{ padding: '48px 32px', textAlign: 'center', maxWidth: '480px', margin: '0 auto' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '18px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px',
              }}
            >
              <CheckCircle2 size={32} color="#34D399" />
            </div>
            <h2 style={{ fontSize: '22px', fontWeight: 700, marginBottom: '12px' }}>
              Verification Request Submitted
            </h2>
            <p style={{ fontSize: '14px', color: '#A1A1AA', marginBottom: '28px', lineHeight: 1.6 }}>
              Your corporate application for <strong style={{ color: '#FFFFFF' }}>{createdApp?.name || companyInfo.name}</strong>{' '}
              has been created on Rain. Proceed to review and accept the KorePay Spend Card consent terms.
            </p>
            <button
              onClick={() => setStep('terms')}
              className="biz-kyb-btn"
              style={{
                width: '100%',
                padding: '14px 24px',
                borderRadius: '14px',
                background: EMBER,
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 700,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Proceed to Card Terms
            </button>
          </div>
        )}

        {/* Agree to Card Terms (Exact 4 Rain checkboxes, NO Authorized User Terms) */}
        {step === 'terms' && (
          <div className="biz-kyb-terms-pane" style={{ padding: '32px', maxWidth: '640px', margin: '0 auto' }}>
            <h2 style={{ fontSize: '20px', fontWeight: 700, marginBottom: '6px' }}>
              Agree to KorePay Card Terms
            </h2>
            <p style={{ fontSize: '12px', color: '#A1A1AA', marginBottom: '20px' }}>
              Please review and accept each consent below to activate your KorePay corporate account.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '24px' }}>
              {[
                {
                  key: 'esign' as const,
                  content: (
                    <>
                      I accept the{' '}
                      <button type="button" onClick={(e) => openDocument(e, 'esign')} style={linkBtnStyle}>
                        E-Sign Consent
                      </button>
                    </>
                  ),
                },
                {
                  key: 'cardTerms' as const,
                  content: (
                    <>
                      I accept the{' '}
                      <button type="button" onClick={(e) => openDocument(e, 'card_terms')} style={linkBtnStyle}>
                        KorePay Card Terms
                      </button>
                      , and the{' '}
                      <button type="button" onClick={(e) => openDocument(e, 'privacy_policy')} style={linkBtnStyle}>
                        Issuer Privacy Policy
                      </button>
                    </>
                  ),
                },
                {
                  key: 'accuracy' as const,
                  content:
                    'I certify that the information I have provided is accurate and that I will abide by all the rules and requirements related to my KorePay Spend Card.',
                },
                {
                  key: 'noSolicitation' as const,
                  content:
                    'I acknowledge that applying for the KorePay Spend Card does not constitute unauthorized solicitation.',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '14px',
                    borderRadius: '14px',
                    background: '#18181C',
                    border: '1px solid rgba(255,255,255,0.09)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={termsAccepted[item.key]}
                    onChange={(e) =>
                      setTermsAccepted((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: EMBER }}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 500, lineHeight: 1.45, color: '#FAFAFA' }}>
                    {item.content}
                  </span>
                </label>
              ))}
            </div>
            {(localError || submitError) && (
              <div
                style={{
                  marginBottom: '14px',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#FCA5A5',
                  fontSize: '12.5px',
                  lineHeight: 1.45,
                }}
              >
                {localError || submitError}
              </div>
            )}
            <button
              disabled={!allTermsChecked || submitting}
              onClick={async () => {
                setLocalError(null);
                try {
                  const fullPayload: BusinessOnboardingPayload = {
                    companyInfo,
                    companyAddress,
                    companyContact,
                    officer,
                    autoApproveSandbox,
                  };
                  let targetId = createdApp?.id || '';
                  if (!targetId) {
                    const created = await onSubmitApplication(fullPayload);
                    setCreatedApp(created);
                    targetId = created.id;
                  }
                  await onFinalize(targetId, fullPayload);
                  setStep('congratulations');
                } catch (err: any) {
                  setLocalError(err?.message || 'Failed to activate business account.');
                }
              }}
              className="biz-kyb-btn"
              style={{
                width: '100%',
                padding: '14px 24px',
                borderRadius: '14px',
                background: allTermsChecked && !submitting ? EMBER : 'rgba(255, 107, 43, 0.35)',
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 700,
                fontSize: '14px',
                cursor: allTermsChecked && !submitting ? 'pointer' : 'not-allowed',
              }}
            >
              {submitting ? 'Activating account...' : 'Accept & Activate Account'}
            </button>
          </div>
        )}

        {/* Congratulations */}
        {step === 'congratulations' && (
          <div className="biz-kyb-center-pane" style={{ padding: '48px 32px', textAlign: 'center', maxWidth: '480px', margin: '0 auto' }}>
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '18px',
                background: 'rgba(255, 107, 43, 0.16)',
                border: '1px solid rgba(255, 107, 43, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 24px',
              }}
            >
              <Sparkles size={32} color="#FF854F" />
            </div>
            <h2 style={{ fontSize: '22px', fontWeight: 700, marginBottom: '12px' }}>
              Congratulations, you're all set!
            </h2>
            <p style={{ fontSize: '14px', color: '#A1A1AA', marginBottom: '28px', lineHeight: 1.6 }}>
              <strong style={{ color: '#FFFFFF' }}>{companyInfo.name}</strong> is now verified and ready
              to receive USD via ACH/Wire and issue corporate cards.
            </p>
            <button
              onClick={() => {
                onClose();
              }}
              style={{
                width: '100%',
                padding: '14px 24px',
                borderRadius: '14px',
                background: EMBER,
                color: '#FFFFFF',
                border: 'none',
                fontWeight: 700,
                fontSize: '14px',
                cursor: 'pointer',
              }}
            >
              Go to Business Dashboard
            </button>
          </div>
        )}
      </div>

      {/* Full-Text Legal Document Viewer */}
      {activeDoc && (
        <div
          onClick={() => setActiveDoc(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100000,
            background: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 520,
              maxHeight: '84vh',
              background: '#121316',
              border: '1px solid rgba(255,255,255,0.14)',
              borderRadius: 20,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 28px 70px rgba(0,0,0,0.75)',
            }}
          >
            <div
              style={{
                padding: '16px 18px',
                borderBottom: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                background: '#16171B',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: 'rgba(255, 107, 43, 0.14)',
                    border: '1px solid rgba(255, 107, 43, 0.3)',
                    color: '#FF8547',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <FileText size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: '#FFFFFF', lineHeight: 1.3 }}>
                    {activeDoc.title}
                  </h3>
                  <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.52)', marginTop: 2 }}>
                    {activeDoc.subtitle} · Last updated: {activeDoc.lastUpdated}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.07)',
                  border: 'none',
                  color: 'rgba(255,255,255,0.75)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '18px 20px',
                overflowY: 'auto',
                flex: 1,
                fontSize: 13,
                lineHeight: 1.65,
                color: 'rgba(255,255,255,0.82)',
              }}
            >
              {activeDoc.sections.map((sec, idx) => (
                <div key={idx} style={{ marginBottom: 18 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: 13.5, fontWeight: 700, color: '#FFFFFF' }}>
                    {sec.heading}
                  </h4>
                  {sec.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} style={{ margin: '0 0 9px', color: 'rgba(255,255,255,0.78)' }}>
                      {p}
                    </p>
                  ))}
                </div>
              ))}
            </div>

            <div
              style={{
                padding: '14px 18px',
                borderTop: '1px solid rgba(255,255,255,0.09)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                background: '#16171B',
              }}
            >
              {activeDoc.externalUrl ? (
                <a
                  href={activeDoc.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#FF8547',
                    textDecoration: 'none',
                  }}
                >
                  Open official link <ExternalLink size={12} />
                </a>
              ) : (
                <span style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.45)' }}>KorePay Legal</span>
              )}

              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                style={{
                  padding: '9px 18px',
                  borderRadius: 999,
                  border: 'none',
                  background: EMBER,
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
