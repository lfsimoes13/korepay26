import React from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

export const WIZARD_EMBER = '#FF6B2B';

export const wizardInputStyle: React.CSSProperties = {
  width: '100%',
  height: 50,
  background: '#090A0D',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: 14,
  padding: '0 15px',
  fontSize: 15,
  color: '#FAFAFA',
  outline: 'none',
  boxSizing: 'border-box',
};

export function wizardOptionCardStyle(selected: boolean): React.CSSProperties {
  return {
    width: '100%',
    padding: '13px 15px',
    borderRadius: 14,
    background: selected ? 'rgba(255, 107, 43, 0.14)' : '#121318',
    border: selected ? '1px solid rgba(255, 107, 43, 0.55)' : '1px solid #26272E',
    color: '#FAFAFA',
    textAlign: 'left',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    transition: 'all 0.15s ease',
  };
}

export interface BusinessStepWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  stepIndex: number; // 0-based
  totalSteps: number;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  canProceed: boolean;
  busy?: boolean;
  error?: string | null;
  onBack?: () => void;
  onNext: () => void;
  submitLabel?: string;
  busyLabel?: string;
  hideFooter?: boolean;
  children: React.ReactNode;
}

export const BusinessStepWizardModal: React.FC<BusinessStepWizardModalProps> = ({
  isOpen,
  onClose,
  stepIndex,
  totalSteps,
  icon,
  title,
  subtitle,
  canProceed,
  busy = false,
  error = null,
  onBack,
  onNext,
  submitLabel = 'Confirm',
  busyLabel = 'Saving...',
  hideFooter = false,
  children,
}) => {
  if (!isOpen) return null;

  const isLastStep = stepIndex >= totalSteps - 1;
  const pct = Math.min(100, Math.max(5, ((stepIndex + 1) / Math.max(1, totalSteps)) * 100));

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        background: 'rgba(9, 9, 9, 0.84)',
        backdropFilter: 'blur(10px)',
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
          maxWidth: 400,
          maxHeight: '86dvh',
          overflowY: 'auto',
          background: 'linear-gradient(180deg, #15171e 0%, #0e1015 100%)',
          border: '1px solid rgba(255,255,255,0.09)',
          borderRadius: 24,
          padding: 22,
          color: '#FAFAFA',
          boxShadow: '0 28px 64px rgba(0, 0, 0, 0.75)',
          boxSizing: 'border-box',
        }}
      >
        {/* Top Row: Back · Passo X de Y · Close */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          {stepIndex > 0 && onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              style={{
                width: 32,
                height: 32,
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.08)',
                color: '#D4D4D8',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <ArrowLeft size={15} />
            </button>
          ) : (
            <div style={{ width: 32, height: 32 }} />
          )}

          <span
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
              padding: '4px 11px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              color: '#D4D4D8',
            }}
          >
            Step {stepIndex + 1} of {totalSteps}
          </span>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.08)',
              color: '#A1A1AA',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={15} />
          </button>
        </div>

        {/* Animated Progress Bar */}
        <div
          style={{
            width: '100%',
            height: 3,
            borderRadius: 999,
            background: '#22242A',
            overflow: 'hidden',
            marginBottom: 22,
          }}
        >
          <div
            style={{
              width: `${pct}%`,
              height: '100%',
              borderRadius: 999,
              background: WIZARD_EMBER,
              transition: 'width 0.22s ease',
            }}
          />
        </div>

        {/* Step Body */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canProceed && !busy) onNext();
          }}
        >
          <div
            key={stepIndex}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              animation: 'kp-fade-in 0.18s ease-out both',
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 16,
                background: 'rgba(255, 107, 43, 0.14)',
                border: '1px solid rgba(255, 107, 43, 0.34)',
                color: WIZARD_EMBER,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {icon}
            </div>

            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 19,
                  fontWeight: 700,
                  color: '#FAFAFA',
                  letterSpacing: '-0.02em',
                }}
              >
                {title}
              </h3>
              <p
                style={{
                  margin: '5px 0 0',
                  fontSize: 13,
                  color: '#8C929C',
                  lineHeight: 1.5,
                }}
              >
                {subtitle}
              </p>
            </div>

            <div>{children}</div>

            {error && (
              <div
                style={{
                  fontSize: 12,
                  color: '#FCA5A5',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  borderRadius: 12,
                  padding: '9px 12px',
                  lineHeight: 1.4,
                }}
              >
                {error}
              </div>
            )}

            {!hideFooter && (
              <button
                type="submit"
                disabled={!canProceed || busy}
                style={{
                  width: '100%',
                  height: 48,
                  marginTop: 4,
                  borderRadius: 14,
                  background: WIZARD_EMBER,
                  border: 'none',
                  color: '#FFFFFF',
                  fontSize: 14.5,
                  fontWeight: 700,
                  cursor: !canProceed || busy ? 'not-allowed' : 'pointer',
                  opacity: !canProceed || busy ? 0.42 : 1,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  transition: 'opacity 0.15s ease',
                }}
              >
                {isLastStep ? (
                  busy ? (busyLabel || 'Saving...') : submitLabel
                ) : (
                  <>
                    Continue <ArrowRight size={16} />
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
