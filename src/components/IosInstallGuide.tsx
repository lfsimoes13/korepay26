import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, PlusSquare, Share, Check } from 'lucide-react';

export const IosInstallGuide: React.FC = () => {
  const [step, setStep] = useState<0 | 1 | 2>(0);

  const steps = [
    {
      title: 'Toque em Compartilhar',
      desc: 'Na barra inferior do Safari, toque no ícone de compartilhar (quadrado com seta para cima).',
    },
    {
      title: 'Adicionar à Tela de Início',
      desc: 'Role o menu para baixo e toque em "Adicionar à Tela de Início".',
    },
    {
      title: 'Confirme em Adicionar',
      desc: 'Toque em "Adicionar" no canto superior direito. O ícone da KorePay aparecerá na sua tela!',
    },
  ];

  return (
    <div style={{
      background: 'rgba(255,255,255,0.03)',
      border: '1px solid rgba(255,255,255,0.09)',
      borderRadius: 18,
      padding: 16,
      display: 'flex',
      flexDirection: 'column',
      gap: 14,
      textAlign: 'left',
    }}>
      {/* Step dots */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: '#FF6B2B', textTransform: 'uppercase', letterSpacing: 0.6 }}>
          Passo {step + 1} de 3
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          {[0, 1, 2].map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStep(i as 0 | 1 | 2)}
              aria-label={`Passo ${i + 1}`}
              style={{
                width: step === i ? 20 : 7,
                height: 7,
                borderRadius: 999,
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                background: step === i ? '#FF6B2B' : 'rgba(255,255,255,0.18)',
                transition: 'all 0.2s ease',
              }}
            />
          ))}
        </div>
      </div>

      {/* Visual iPhone mockup */}
      <div style={{
        background: '#0C0C10',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 14,
        padding: 14,
        minHeight: 112,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}>
        {step === 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: '#71717A', textAlign: 'center' }}>Barra inferior do Safari</div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              background: 'rgba(255,255,255,0.05)',
              borderRadius: 12,
              padding: '10px 12px',
            }}>
              <ChevronLeft size={18} color="#52525B" />
              <ChevronRight size={18} color="#52525B" />
              <div style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'rgba(255, 107, 43, 0.2)',
                border: '2px solid #FF6B2B',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 18px rgba(255, 107, 43, 0.45)',
              }}>
                <Share size={18} color="#FF6B2B" />
              </div>
              <div style={{ width: 16, height: 16, borderRadius: 4, border: '1.5px solid #52525B' }} />
            </div>
          </div>
        )}

        {step === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, color: '#71717A', paddingLeft: 4 }}>Menu do Safari</div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 12px',
              borderRadius: 10,
              background: 'rgba(255, 107, 43, 0.16)',
              border: '1.5px solid #FF6B2B',
              color: '#FAFAFA',
              fontSize: 13,
              fontWeight: 600,
            }}>
              <span>Adicionar à Tela de Início</span>
              <PlusSquare size={18} color="#FF6B2B" />
            </div>
          </div>
        )}

        {step === 2 && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <img src="/apple-touch-icon.png" alt="KorePay" style={{ width: 42, height: 42, borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)' }} />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FAFAFA' }}>KorePay</div>
                <div style={{ fontSize: 11, color: '#71717A' }}>webapp.korepay.us.com</div>
              </div>
            </div>
            <div style={{
              padding: '6px 12px',
              borderRadius: 8,
              background: '#FF6B2B',
              color: '#FFF',
              fontSize: 12,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}>
              <Check size={14} /> Adicionar
            </div>
          </div>
        )}
      </div>

      {/* Text + Navigation */}
      <div>
        <div style={{ fontSize: 14.5, fontWeight: 700, color: '#FAFAFA', marginBottom: 4 }}>
          {steps[step].title}
        </div>
        <div style={{ fontSize: 12.5, color: '#A1A1AA', lineHeight: 1.45 }}>
          {steps[step].desc}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {step > 0 && (
          <button
            type="button"
            onClick={() => setStep((s) => (s - 1) as 0 | 1 | 2)}
            style={{
              flex: 1,
              height: 38,
              borderRadius: 10,
              border: '1px solid rgba(255,255,255,0.12)',
              background: 'transparent',
              color: '#E4E4E7',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Voltar
          </button>
        )}
        <button
          type="button"
          onClick={() => setStep((s) => (s < 2 ? ((s + 1) as 0 | 1 | 2) : 0))}
          style={{
            flex: 2,
            height: 38,
            borderRadius: 10,
            border: 'none',
            background: step < 2 ? 'rgba(255, 107, 43, 0.18)' : 'rgba(255,255,255,0.08)',
            color: step < 2 ? '#FF6B2B' : '#FAFAFA',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {step < 2 ? 'Próximo passo →' : 'Rever passos'}
        </button>
      </div>
    </div>
  );
};
