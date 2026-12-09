import React, { useEffect, useRef, useState } from 'react';
import { X, Camera, AlertCircle } from 'lucide-react';

interface QrScannerModalProps {
  open: boolean;
  title?: string;
  onScan: (value: string) => void;
  onClose: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  open,
  title = 'Escanear QR Code',
  onScan,
  onClose
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const start = async () => {
      setError('');
      setStarting(true);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Câmera não disponível neste navegador.');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setStarting(false);

        const Detector = (window as any).BarcodeDetector;
        if (!Detector) {
          setError('Seu navegador abriu a câmera, mas não possui leitor QR nativo. Cole o endereço ou use Chrome/Safari atualizado.');
          return;
        }

        const detector = new Detector({ formats: ['qr_code'] });
        const tick = async () => {
          if (cancelled) return;
          try {
            if (videoRef.current && videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                onScan(String(codes[0].rawValue).trim());
                onClose();
                return;
              }
            }
          } catch {}
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err: any) {
        setStarting(false);
        setError(
          err?.name === 'NotAllowedError'
            ? 'Permissão de câmera negada. Autorize a câmera nas configurações do navegador.'
            : err?.message || 'Não foi possível iniciar a câmera.'
        );
      }
    };

    start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(0,0,0,0.84)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 360,
          background: '#141417',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 22,
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0,0,0,0.75)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700, color: '#FAFAFA' }}>
            <Camera size={17} color="#FF6B2B" /> {title}
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.08)', color: '#FAFAFA', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={15} />
          </button>
        </div>

        <div style={{ position: 'relative', width: '100%', aspectRatio: '1 / 1', background: '#000', overflow: 'hidden' }}>
          <video
            ref={videoRef}
            playsInline
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
          {/* Mira laranja KorePay */}
          <div style={{
            position: 'absolute',
            inset: '18%',
            border: '2px solid rgba(255,107,43,0.85)',
            borderRadius: 18,
            boxShadow: '0 0 0 9999px rgba(0,0,0,0.38)',
            pointerEvents: 'none'
          }} />
          {starting && !error && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.65)', color: '#A1A1AA', fontSize: 13 }}>
              Abrindo câmera...
            </div>
          )}
        </div>

        <div style={{ padding: '14px 16px', textAlign: 'center' }}>
          {error ? (
            <div style={{ fontSize: 12.5, color: '#FCA5A5', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, lineHeight: 1.45 }}>
              <AlertCircle size={15} style={{ flexShrink: 0 }} /> {error}
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: '#8C929C' }}>
              Aponte a câmera para o QR Code da tag KorePay ou da carteira USDT.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
