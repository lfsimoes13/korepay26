export interface ReceiptData {
  id: string;
  title: string;
  statusLabel: string;
  amountText: string;
  isPositive: boolean;
  dateTime: string;
  subtitle?: string;
  localBrlText?: string;
  feeText?: string;
  txHash?: string;
  userName?: string;
}

export interface AffiliatePdfReportData {
  ownerLabel: string;
  codes: string[];
  periodLabel: string;
  kpis: { label: string; value: string; sub?: string }[];
  dailySeries: { label: string; count: number }[];
  rows: { date: string; name: string; code: string; extra: string }[];
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/** Converte um Canvas em um arquivo PDF 1.4 binário real (funciona offline e sem window.open!) */
function canvasToPdfBlob(canvas: HTMLCanvasElement): Blob {
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
  const b64 = jpegDataUrl.split(',')[1];
  const binStr = atob(b64);
  const imgBytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) imgBytes[i] = binStr.charCodeAt(i);

  // Página proporcional em pontos PDF (largura padrão A4 = 595pt)
  const pageW = 595;
  const pageH = Math.round((canvas.height / canvas.width) * pageW);

  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;

  const pushStr = (s: string) => {
    const b = enc.encode(s);
    chunks.push(b);
    len += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    len += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  offsets.push(len);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(len);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(len);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  offsets.push(len);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
  );
  pushBytes(imgBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = `q\n${pageW} 0 0 ${pageH} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(len);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefPos = len;
  pushStr(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

/** Modal de preview universal (garante funcionamento dentro do Telegram Mini App / WebViews) */
function showInAppPreviewModal(previewDataUrl: string, blob: Blob, filename: string, mime: string) {
  const existing = document.getElementById('kp-export-preview-modal');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'kp-export-preview-modal';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.85);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;';

  const card = document.createElement('div');
  card.style.cssText =
    'width:100%;max-width:420px;max-height:90vh;background:#141417;border:1px solid rgba(255,255,255,0.12);border-radius:20px;padding:16px;display:flex;flex-direction:column;gap:12px;color:#fff;box-sizing:border-box;';

  const top = document.createElement('div');
  top.style.cssText = 'display:flex;align-items:center;justify-content:space-between;';
  top.innerHTML = `<span style="font-weight:700;font-size:14.5px;">${mime === 'application/pdf' ? 'Comprovante PDF Pronto' : 'Comprovante PNG Pronto'}</span>`;

  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText =
    'width:30px;height:30px;border-radius:50%;border:none;background:rgba(255,255,255,0.1);color:#fff;cursor:pointer;font-size:14px;';
  closeBtn.onclick = () => overlay.remove();
  top.appendChild(closeBtn);

  const imgWrap = document.createElement('div');
  imgWrap.style.cssText = 'overflow-y:auto;border-radius:12px;border:1px solid rgba(255,255,255,0.08);background:#09090b;max-height:58vh;';
  const img = document.createElement('img');
  img.src = previewDataUrl;
  img.alt = filename;
  img.style.cssText = 'width:100%;height:auto;display:block;';
  imgWrap.appendChild(img);

  const hint = document.createElement('div');
  hint.style.cssText = 'font-size:12px;color:#A1A1AA;text-align:center;';
  hint.textContent =
    mime === 'application/pdf'
      ? 'Toque em Baixar / Compartilhar abaixo para salvar o PDF.'
      : 'Toque em Baixar / Compartilhar ou pressione a imagem para salvar.';

  const actions = document.createElement('div');
  actions.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;';

  const dlBtn = document.createElement('button');
  dlBtn.textContent = mime === 'application/pdf' ? 'Baixar PDF' : 'Baixar Imagem';
  dlBtn.style.cssText =
    'height:44px;border-radius:12px;border:none;background:#FF6B2B;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;';
  dlBtn.onclick = async () => {
    const file = new File([blob], filename, { type: mime });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch {}
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 1500);
  };

  const okBtn = document.createElement('button');
  okBtn.textContent = 'Fechar';
  okBtn.style.cssText =
    'height:44px;border-radius:12px;border:1px solid rgba(255,255,255,0.14);background:#242428;color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;';
  okBtn.onclick = () => overlay.remove();

  actions.appendChild(dlBtn);
  actions.appendChild(okBtn);
  card.appendChild(top);
  card.appendChild(imgWrap);
  card.appendChild(hint);
  card.appendChild(actions);
  overlay.appendChild(card);
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.remove();
  };
  document.body.appendChild(overlay);
}

/** Entrega universal: Web Share (mobile) → Download Blob (desktop) → Preview Modal (Telegram WebView) */
async function deliverFile(blob: Blob, filename: string, mime: string, previewDataUrl: string): Promise<void> {
  const isTelegramWebView = !!(window as any)?.Telegram?.WebApp?.initData || window.self !== window.top;

  // 1) Tenta Web Share API nativa com arquivo (iOS/Android)
  try {
    const file = new File([blob], filename, { type: mime });
    if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return; // usuário cancelou o share nativo
  }

  // 2) Download direto via Blob URL (Desktop browsers)
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      link.remove();
      URL.revokeObjectURL(url);
    }, 2000);
  } catch {}

  // 3) Se estiver dentro do Telegram Mini App / iframe (onde <a download> costuma ser bloqueado), abre o modal de preview na hora
  if (isTelegramWebView) {
    showInAppPreviewModal(previewDataUrl, blob, filename, mime);
  }
}

function buildReceiptCanvas(receipt: ReceiptData): HTMLCanvasElement {
  const W = 880;
  const H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W / 2, 0, 20, W / 2, 0, 520);
  glow.addColorStop(0, 'rgba(255, 107, 43, 0.22)');
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 520);

  roundRect(ctx, 48, 56, W - 96, H - 112, 32);
  ctx.fillStyle = '#121215';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.stroke();

  ctx.fillStyle = '#FF6B2B';
  ctx.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KOREPAY', 96, 132);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.font = '600 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('COMPROVANTE OFICIAL', W - 96, 130);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(96, 164);
  ctx.lineTo(W - 96, 164);
  ctx.stroke();

  ctx.textAlign = 'center';
  roundRect(ctx, W / 2 - 170, 206, 340, 44, 22);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
  ctx.stroke();

  ctx.fillStyle = '#34D399';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(receipt.statusLabel, W / 2, 235);

  ctx.fillStyle = receipt.isPositive ? '#10B981' : '#FFFFFF';
  ctx.font = '800 64px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(receipt.amountText, W / 2, 336);

  if (receipt.localBrlText) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(receipt.localBrlText, W / 2, 378);
  }

  const rows: [string, string][] = [
    ['Descrição', receipt.title],
    ['Data e Hora', receipt.dateTime],
    ...(receipt.subtitle ? [['Tipo / Canal', receipt.subtitle] as [string, string]] : []),
    ...(receipt.feeText ? [['Taxa', receipt.feeText] as [string, string]] : []),
    ...(receipt.userName ? [['Titular', receipt.userName] as [string, string]] : []),
    ['ID da Transação', receipt.id],
    ...(receipt.txHash ? [['Hash / Ref', `${receipt.txHash.slice(0, 14)}...${receipt.txHash.slice(-10)}`] as [string, string]] : [])
  ];

  let y = 448;
  for (const [label, val] of rows) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.moveTo(96, y - 34);
    ctx.lineTo(W - 96, y - 34);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(label, 96, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#FAFAFA';
    ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const trimmed = val.length > 34 ? `${val.slice(0, 32)}…` : val;
    ctx.fillText(trimmed, W - 96, y);

    y += 72;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Documento gerado eletronicamente pela KorePay · korepay.us.com', W / 2, H - 96);

  return canvas;
}

export async function exportReceiptAsPng(receipt: ReceiptData): Promise<void> {
  const canvas = buildReceiptCanvas(receipt);
  const previewDataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve) =>
    canvas.toBlob((b) => resolve(b || new Blob()), 'image/png')
  );
  const safeId = String(receipt.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  await deliverFile(blob, `comprovante-korepay-${safeId}.png`, 'image/png', previewDataUrl);
}

export async function exportReceiptAsPdf(receipt: ReceiptData): Promise<void> {
  const canvas = buildReceiptCanvas(receipt);
  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const pdfBlob = canvasToPdfBlob(canvas);
  const safeId = String(receipt.id || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16);
  await deliverFile(pdfBlob, `comprovante-korepay-${safeId}.pdf`, 'application/pdf', previewDataUrl);
}

/** Exporta Relatório Executivo de Afiliado/Representante como PDF binário real (sem window.open!) */
export async function exportAffiliateReportAsPdf(report: AffiliatePdfReportData): Promise<void> {
  const W = 1200;
  const visibleRows = report.rows.slice(0, 22);
  const H = Math.max(1180, 740 + visibleRows.length * 46 + 90);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // White executive page
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#FF6B2B';
  ctx.font = '800 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('KOREPAY · RELATÓRIO DE AFILIADO / REPRESENTANTE', 64, 72);

  ctx.fillStyle = '#111827';
  ctx.font = '800 36px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(report.ownerLabel, 64, 118);

  ctx.fillStyle = '#4B5563';
  ctx.font = '500 17px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Período: ${report.periodLabel}  ·  Códigos: ${report.codes.join(', ') || '—'}`, 64, 150);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#6B7280';
  ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Gerado em ${new Date().toLocaleString('pt-BR')}`, W - 64, 72);

  ctx.strokeStyle = '#FF6B2B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(64, 174);
  ctx.lineTo(W - 64, 174);
  ctx.stroke();

  // 4 KPIs
  const kpiW = (W - 128 - 36) / 4;
  report.kpis.slice(0, 4).forEach((k, i) => {
    const x = 64 + i * (kpiW + 12);
    roundRect(ctx, x, 200, kpiW, 118, 14);
    ctx.fillStyle = '#F9FAFB';
    ctx.fill();
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#6B7280';
    ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(k.label.toUpperCase(), x + 18, 232);

    ctx.fillStyle = i === 0 ? '#FF6B2B' : '#111827';
    ctx.font = '800 30px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(k.value, x + 18, 274);

    if (k.sub) {
      ctx.fillStyle = '#6B7280';
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(k.sub.slice(0, 28), x + 18, 300);
    }
  });

  // Chart Box
  roundRect(ctx, 64, 344, W - 128, 250, 14);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E5E7EB';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Evolução de Indicações', 88, 382);

  const series = report.dailySeries || [];
  const maxVal = Math.max(1, ...series.map((s) => s.count));
  const chartW = W - 180;
  const stepX = chartW / Math.max(1, series.length);
  const barW = Math.max(12, Math.min(34, stepX - 10));

  series.forEach((s, idx) => {
    const barH = Math.max(6, Math.round((s.count / maxVal) * 140));
    const x = 90 + idx * stepX;
    const y = 550 - barH;
    roundRect(ctx, x, y, barW, barH, 6);
    ctx.fillStyle = s.count > 0 ? '#FF6B2B' : '#E5E7EB';
    ctx.fill();

    if (s.count > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#111827';
      ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(String(s.count), x + barW / 2, y - 6);
    }
    if (series.length <= 15 || idx % 3 === 0 || idx === series.length - 1) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#6B7280';
      ctx.font = '500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(s.label, x + barW / 2, 574);
    }
  });

  // Table Box
  const tableTop = 620;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Usuários Indicados (${report.rows.length})`, 64, tableTop + 24);

  const colX = [64, 300, 700, 930];
  ctx.fillStyle = '#6B7280';
  ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('DATA / HORA', colX[0], tableTop + 62);
  ctx.fillText('USUÁRIO', colX[1], tableTop + 62);
  ctx.fillText('CÓDIGO', colX[2], tableTop + 62);
  ctx.fillText('STATUS / ID', colX[3], tableTop + 62);

  ctx.strokeStyle = '#D1D5DB';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, tableTop + 74);
  ctx.lineTo(W - 64, tableTop + 74);
  ctx.stroke();

  let rowY = tableTop + 108;
  if (visibleRows.length === 0) {
    ctx.fillStyle = '#6B7280';
    ctx.font = '500 15px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Nenhuma indicação registrada neste período.', 64, rowY);
  } else {
    for (const r of visibleRows) {
      ctx.fillStyle = '#4B5563';
      ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(r.date, colX[0], rowY);

      ctx.fillStyle = '#111827';
      ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(r.name.slice(0, 34), colX[1], rowY);

      ctx.fillStyle = '#FF6B2B';
      ctx.font = '700 14px monospace';
      ctx.fillText(r.code, colX[2], rowY);

      ctx.fillStyle = '#374151';
      ctx.font = '500 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(r.extra.slice(0, 24), colX[3], rowY);

      ctx.strokeStyle = '#F3F4F6';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(64, rowY + 14);
      ctx.lineTo(W - 64, rowY + 14);
      ctx.stroke();

      rowY += 44;
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9CA3AF';
  ctx.font = '500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('KorePay · Documento gerado eletronicamente', W / 2, H - 36);

  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const pdfBlob = canvasToPdfBlob(canvas);
  const slugSafe = report.ownerLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'afiliado';
  await deliverFile(pdfBlob, `relatorio-korepay-${slugSafe}.pdf`, 'application/pdf', previewDataUrl);
}
