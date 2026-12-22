import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileText, ArrowLeft, ShieldCheck } from 'lucide-react';
import { LEGAL_DOCUMENTS, type LegalDocument } from '../constants/legalAgreements';

interface LegalDocumentPageProps {
  pathname: string;
}

function resolveLegalDocument(pathname: string): LegalDocument {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/legal/e-sign-consent') return LEGAL_DOCUMENTS.esign;
  if (clean === '/legal/card-terms') return LEGAL_DOCUMENTS.card_terms;
  if (clean === '/legal/issuer-privacy-policy') return LEGAL_DOCUMENTS.privacy_policy;
  if (clean === '/legal/virtual-account-terms') return LEGAL_DOCUMENTS.virtual_account_terms;
  return LEGAL_DOCUMENTS.authorized_user;
}

export const LegalDocumentPage: React.FC<LegalDocumentPageProps> = ({ pathname }) => {
  const doc = resolveLegalDocument(pathname);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [readProgress, setReadProgress] = useState(0);
  const [reachedEnd, setReachedEnd] = useState(false);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const pct = Math.min(100, Math.max(0, Math.round((el.scrollTop / maxScroll) * 100)));
    setReadProgress(pct);
    if (pct >= 90 && !reachedEnd) {
      setReachedEnd(true);
      if (doc.id === 'authorized_user') {
        try {
          localStorage.setItem('korepay_au_agreement_scrolled', String(Date.now()));
        } catch {}
      }
    }
  };

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    // If viewport is tall enough that no scroll is required, count it cleanly once mounted
    if (el.scrollHeight <= el.clientHeight + 24) {
      setReadProgress(100);
      setReachedEnd(true);
      if (doc.id === 'authorized_user') {
        try {
          localStorage.setItem('korepay_au_agreement_scrolled', String(Date.now()));
        } catch {}
      }
    }
  }, [doc.id]);

  const handleCloseReturn = () => {
    if (typeof window !== 'undefined') {
      if (window.opener || window.history.length <= 1) {
        window.close();
      }
      if (window.history.length > 1) {
        window.history.back();
      } else {
        window.location.href = '/account/business/user';
      }
    }
  };

  return (
    <div
      ref={scrollContainerRef}
      onScroll={handleScroll}
      style={{
        height: '100dvh',
        overflowY: 'auto',
        background: '#09090B',
        color: '#FAFAFA',
        fontFamily: 'var(--font-sans, Inter, -apple-system, BlinkMacSystemFont, sans-serif)',
        WebkitOverflowScrolling: 'touch',
      }}
    >
      {/* Sticky Top Bar + Reading Progress */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 20,
          background: 'rgba(12, 13, 16, 0.94)',
          backdropFilter: 'blur(10px)',
          WebkitBackdropFilter: 'blur(10px)',
          borderBottom: '1px solid #23252C',
        }}
      >
        <div
          style={{
            maxWidth: 780,
            margin: '0 auto',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'rgba(255, 107, 43, 0.14)',
                border: '1px solid rgba(255, 107, 43, 0.34)',
                color: '#FF854F',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <FileText size={17} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, color: '#FF9E75', fontWeight: 700, letterSpacing: '0.03em' }}>
                KOREPAY LEGAL
              </div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: '#FAFAFA',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {doc.title}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: reachedEnd ? '#4ADE80' : '#8C929C',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {readProgress}% read
            </span>
            <button
              type="button"
              onClick={handleCloseReturn}
              style={{
                padding: '8px 13px',
                borderRadius: 10,
                background: '#1C1D22',
                border: '1px solid #2D3039',
                color: '#FAFAFA',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <ArrowLeft size={14} /> Close &amp; Return
            </button>
          </div>
        </div>

        {/* Live Reading Progress Track */}
        <div style={{ height: 3, width: '100%', background: '#1A1C22' }}>
          <div
            style={{
              height: '100%',
              width: `${readProgress}%`,
              background: reachedEnd ? '#34D399' : '#FF6B2B',
              transition: 'width 0.12s ease-out, background 0.2s ease',
            }}
          />
        </div>
      </header>

      {/* Main Document Content */}
      <main
        style={{
          maxWidth: 780,
          margin: '0 auto',
          padding: '28px 20px 64px',
        }}
      >
        <div
          style={{
            background: '#121317',
            border: '1px solid #24262E',
            borderRadius: 18,
            padding: '28px 24px',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(255, 107, 43, 0.12)',
              border: '1px solid rgba(255, 107, 43, 0.28)',
              color: '#FF9E75',
              fontSize: 11.5,
              fontWeight: 600,
              marginBottom: 14,
            }}
          >
            <ShieldCheck size={13} /> Official KorePay Program Disclosure
          </div>

          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#FFFFFF', letterSpacing: '-0.02em' }}>
            {doc.title}
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 13.5, color: '#9CA3AF' }}>
            {doc.subtitle} · Last updated: {doc.lastUpdated}
          </p>

          <hr style={{ border: 'none', borderTop: '1px solid #23252C', margin: '22px 0' }} />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {doc.sections.map((section, idx) => (
              <section key={idx}>
                <h2 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 700, color: '#FFFFFF' }}>
                  {section.heading}
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {section.paragraphs.map((p, pIdx) => (
                    <p
                      key={pIdx}
                      style={{
                        margin: 0,
                        fontSize: 14,
                        lineHeight: 1.7,
                        color: '#D4D4D8',
                      }}
                    >
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {/* Explicit End of Document Block */}
          <div
            style={{
              marginTop: 32,
              padding: '18px 20px',
              borderRadius: 14,
              background: reachedEnd ? 'rgba(52, 211, 153, 0.08)' : '#171920',
              border: reachedEnd ? '1px solid rgba(52, 211, 153, 0.35)' : '1px solid #262932',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={20} color={reachedEnd ? '#34D399' : '#71717A'} />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>
                  End of Document — {doc.title}
                </div>
                <div style={{ fontSize: 12, color: '#9CA3AF', marginTop: 2 }}>
                  {reachedEnd
                    ? 'You have reviewed the full agreement. Return to the onboarding tab to check the acceptance box.'
                    : 'Scroll to the end of this page to review all terms before returning.'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCloseReturn}
              style={{
                padding: '10px 16px',
                borderRadius: 10,
                background: '#FF6B2B',
                border: 'none',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Return to Onboarding
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
