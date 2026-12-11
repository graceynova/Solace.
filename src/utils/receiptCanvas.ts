import {
  BuiltReceiptData,
  RECEIPT_ITEMS_PER_PAGE,
  ReceiptLineItem,
  ReceiptPaperTone,
} from './receiptBuilder';

const MONOGRAM_MAIN_PATH =
  'M84 23 C106 22, 122 32, 120 48 C118 59, 104 62, 99 54 C96 48, 103 41, 105 36 C102 29, 92 27, 82 28 C62 29, 55 41, 59 53 C65 65, 85 70, 102 80 C118 90, 125 106, 116 122 C108 134, 92 139, 74 138 C50 138, 36 126, 39 110 C41 99, 55 96, 60 104 C63 110, 56 118, 54 123 C58 130, 67 132, 76 132 C96 131, 104 118, 100 105 C96 93, 80 88, 62 79 C48 72, 41 65, 40 56 C36 36, 56 23, 84 23 Z';
const MONOGRAM_RIBBON_1 =
  'M52 34 C24 44, 22 74, 52 82 C84 90, 128 80, 134 52 C138 30, 114 14, 86 23';
const MONOGRAM_RIBBON_2 =
  'M118 112 C122 134, 96 148, 66 144 C48 142, 38 130, 42 116';

interface PaperPalette {
  base: string;
  shade: string;
  ink: string;
  muted: string;
  subtleLine: string;
  isPureWhite: boolean;
}

function getPaperPalette(tone: ReceiptPaperTone): PaperPalette {
  if (tone === 'pure_white') {
    return {
      base: '#FFFFFF',
      shade: '#FAFAFA',
      ink: '#141416',
      muted: '#66666D',
      subtleLine: 'rgba(20, 20, 22, 0.22)',
      isPureWhite: true,
    };
  }
  if (tone === 'soft_ivory') {
    return {
      base: '#FDFBF7',
      shade: '#F3EFE6',
      ink: '#1A1A1D',
      muted: '#66635D',
      subtleLine: 'rgba(26, 26, 29, 0.24)',
      isPureWhite: false,
    };
  }
  return {
    base: '#FAF5EB',
    shade: '#EFE6D5',
    ink: '#1E1C1A',
    muted: '#6A6258',
    subtleLine: 'rgba(30, 28, 26, 0.26)',
    isPureWhite: false,
  };
}

function buildSerratedPaperPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  toothW = 12,
  toothH = 7
) {
  const count = Math.max(8, Math.round(w / toothW));
  const step = w / count;

  ctx.beginPath();
  ctx.moveTo(x, y + toothH);

  for (let i = 0; i < count; i += 1) {
    const midX = x + i * step + step / 2;
    const nextX = x + (i + 1) * step;
    ctx.lineTo(midX, y);
    ctx.lineTo(nextX, y + toothH);
  }

  ctx.lineTo(x + w, y + h - toothH);

  for (let i = count - 1; i >= 0; i -= 1) {
    const midX = x + i * step + step / 2;
    const prevX = x + i * step;
    ctx.lineTo(midX, y + h);
    ctx.lineTo(prevX, y + h - toothH);
  }

  ctx.closePath();
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawDoubleRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.moveTo(x1, y + 3.5);
  ctx.lineTo(x2, y + 3.5);
  ctx.stroke();
  ctx.restore();
}

function drawDashedRule(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
  ctx.restore();
}

function drawSolaceMonogram(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  topY: number,
  size: number,
  inkColor: string
) {
  const scale = size / 160;
  ctx.save();
  ctx.translate(centerX - size / 2, topY);
  ctx.scale(scale, scale);

  const mainP = new Path2D(MONOGRAM_MAIN_PATH);
  ctx.fillStyle = inkColor;
  ctx.fill(mainP);

  const r1 = new Path2D(MONOGRAM_RIBBON_1);
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(r1);

  const r2 = new Path2D(MONOGRAM_RIBBON_2);
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 2.0;
  ctx.stroke(r2);

  ctx.restore();
}

function drawBarcode(
  ctx: CanvasRenderingContext2D,
  digits: string,
  centerX: number,
  topY: number,
  targetWidth: number,
  barHeight: number,
  inkColor: string
) {
  const pattern: number[] = [2, 1, 1, 2, 1];
  for (let i = 0; i < digits.length; i += 1) {
    const code = digits.charCodeAt(i);
    pattern.push(
      (code % 3) + 1,
      ((code >> 1) % 2) + 1,
      ((code >> 2) % 3) + 1,
      1
    );
  }
  pattern.push(2, 1, 2);

  const totalUnits = pattern.reduce((s, u) => s + u, 0);
  const unitW = targetWidth / Math.max(1, totalUnits);
  let cursorX = centerX - targetWidth / 2;

  ctx.save();
  ctx.fillStyle = inkColor;
  for (let i = 0; i < pattern.length; i += 1) {
    const barW = pattern[i] * unitW;
    if (i % 2 === 0) {
      ctx.fillRect(cursorX, topY, Math.max(1, barW - 0.15), barHeight);
    }
    cursorX += barW;
  }

  ctx.font =
    '500 11px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(digits, centerX, topY + barHeight + 6);
  ctx.restore();
}

export interface RenderReceiptCanvasOptions {
  pageIndex?: number | 'all'; // 0-based page index หรือ 'all' สำหรับใบเสร็จยาวแผ่นเดียว
  scale?: number; // ค่าเริ่มต้น 2 (Retina คมชัด)
}

export async function renderReceiptToCanvas(
  receipt: BuiltReceiptData,
  opts: RenderReceiptCanvasOptions = {}
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading timeout
    }
  }

  const scale = opts.scale ?? 2;
  const isAllMode = opts.pageIndex === 'all';
  const safePageIdx =
    typeof opts.pageIndex === 'number'
      ? Math.max(0, Math.min(receipt.pages.length - 1, opts.pageIndex))
      : 0;

  const activePage = receipt.pages[safePageIdx] || receipt.pages[0];
  const itemsToDraw: ReceiptLineItem[] = isAllMode
    ? receipt.allItems
    : activePage?.items || [];

  const isFirstHeader = isAllMode ? true : Boolean(activePage?.isFirstPage);
  const isLastFooter = isAllMode ? true : Boolean(activePage?.isLastPage);
  const totalPages = receipt.pages.length;

  const palette = getPaperPalette(receipt.paperTone);

  const outerPad = 14;
  const paperW = 420;
  const innerPadX = 28;
  const contentW = paperW - innerPadX * 2;

  const topLogoBlockH = isFirstHeader ? 128 : 56;
  const metaBlockH = isFirstHeader ? 98 : 34;
  const tableHeaderH = 30;
  const itemRowH = 38;
  const perforationCount =
    isAllMode && itemsToDraw.length > RECEIPT_ITEMS_PER_PAGE
      ? Math.floor((itemsToDraw.length - 1) / RECEIPT_ITEMS_PER_PAGE)
      : 0;
  const itemsBlockH =
    itemsToDraw.length === 0
      ? 62
      : itemsToDraw.length * itemRowH + perforationCount * 28;
  const totalsBlockH = isLastFooter
    ? receipt.billTypeLabel.includes('&') ||
      receipt.billTypeLabel.includes('ALL')
      ? 112
      : 78
    : 48;
  const barcodeFooterH = isLastFooter ? 118 : 34;

  const paperH =
    26 +
    topLogoBlockH +
    metaBlockH +
    tableHeaderH +
    itemsBlockH +
    totalsBlockH +
    barcodeFooterH +
    24;

  const canvasW = paperW + outerPad * 2;
  const canvasH = paperH + outerPad * 2;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(canvasW * scale);
  canvas.height = Math.round(canvasH * scale);

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.scale(scale, scale);
  ctx.clearRect(0, 0, canvasW, canvasH);

  ctx.save();
  buildSerratedPaperPath(ctx, outerPad, outerPad, paperW, paperH, 12, 7);
  ctx.shadowColor = 'rgba(24, 24, 27, 0.14)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = palette.base;
  ctx.fill();
  ctx.restore();

  ctx.save();
  buildSerratedPaperPath(ctx, outerPad, outerPad, paperW, paperH, 12, 7);
  ctx.clip();

  if (palette.isPureWhite) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(outerPad, outerPad, paperW, paperH);
  } else {
    const paperGrad = ctx.createLinearGradient(
      outerPad,
      outerPad,
      outerPad + paperW,
      outerPad + paperH
    );
    paperGrad.addColorStop(0, palette.base);
    paperGrad.addColorStop(0.45, palette.shade);
    paperGrad.addColorStop(0.55, palette.base);
    paperGrad.addColorStop(1, palette.shade);
    ctx.fillStyle = paperGrad;
    ctx.fillRect(outerPad, outerPad, paperW, paperH);

    const creaseGrad = ctx.createRadialGradient(
      outerPad + paperW * 0.25,
      outerPad + paperH * 0.3,
      10,
      outerPad + paperW * 0.25,
      outerPad + paperH * 0.3,
      paperW * 0.85
    );
    creaseGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
    creaseGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = creaseGrad;
    ctx.fillRect(outerPad, outerPad, paperW, paperH);
  }

  const leftX = outerPad + innerPadX;
  const rightX = outerPad + paperW - innerPadX;
  const centerX = outerPad + paperW / 2;
  let y = outerPad + 28;

  if (isFirstHeader) {
    drawSolaceMonogram(ctx, centerX, y, 54, palette.ink);
    y += 58;

    ctx.fillStyle = palette.ink;
    ctx.font =
      'italic 400 32px "PP Editorial New", "PPEditorialNew-Italic", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('silkysolace.', centerX, y);
    y += 40;

    ctx.fillStyle = palette.muted;
    ctx.font =
      '500 10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
      `RECEIPT ${receipt.receiptNo}  ·  ${receipt.modeLabel}`,
      centerX,
      y
    );
    y += 24;
  } else {
    ctx.fillStyle = palette.ink;
    ctx.font =
      'italic 400 20px "PP Editorial New", "PPEditorialNew-Italic", Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('silkysolace.', leftX, y);

    ctx.fillStyle = palette.muted;
    ctx.font =
      '500 10.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `PAGE ${activePage.pageNumber} / ${totalPages}  (${receipt.receiptNo})`,
      rightX,
      y + 5
    );
    y += 38;
  }

  drawDoubleRule(ctx, leftX, rightX, y, palette.subtleLine);
  y += 12;

  const monoFont =
    '500 11px "Prompt", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  const monoBoldFont =
    '700 11.5px "Prompt", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

  if (isFirstHeader) {
    const metaRows: Array<[string, string]> = [
      ['DATE', receipt.dateRangeLabel],
      ['LEDGER', receipt.ledgerName],
      ['ACCOUNT', receipt.accountsLabel],
      ['FILTER', `${receipt.billTypeLabel} · ${receipt.categoriesLabel}`],
    ];

    ctx.font = monoFont;
    ctx.textBaseline = 'top';
    for (const [k, v] of metaRows) {
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.fillText(`${k}:`, leftX, y);

      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'right';
      const fitted = truncateTextToWidth(ctx, v, contentW - 76);
      ctx.fillText(fitted, rightX, y);
      y += 19;
    }
    y += 4;
  } else {
    ctx.font =
      '500 10px "Prompt", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.fillText(`CONTINUED (P.${activePage.pageNumber - 1})`, leftX, y);

    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'right';
    const fittedDate = truncateTextToWidth(
      ctx,
      receipt.dateRangeLabel,
      contentW - 145
    );
    ctx.fillText(fittedDate, rightX, y);
    y += 22;
  }

  drawDoubleRule(ctx, leftX, rightX, y, palette.subtleLine);
  y += 14;

  ctx.font =
    '700 10.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = palette.muted;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('NO   ITEM', leftX, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', rightX, y);
  y += 16;

  drawDashedRule(ctx, leftX, rightX, y, palette.subtleLine);
  y += 10;

  if (itemsToDraw.length === 0) {
    ctx.font = monoFont;
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      receipt.lang === 'th'
        ? 'ไม่มีรายการที่ตรงตามเงื่อนไข'
        : 'NO MATCHING TRANSACTIONS',
      centerX,
      y + 18
    );
    y += 58;
  } else {
    itemsToDraw.forEach((item, idx) => {
      if (isAllMode && idx > 0 && idx % RECEIPT_ITEMS_PER_PAGE === 0) {
        y += 6;
        drawDashedRule(ctx, leftX, rightX, y, palette.subtleLine);
        ctx.font =
          '500 9.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = palette.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(
          `✂  PAGE ${Math.floor(idx / RECEIPT_ITEMS_PER_PAGE) + 1} / ${totalPages}`,
          centerX,
          y + 5
        );
        y += 22;
      }

      ctx.font = monoFont;
      ctx.textBaseline = 'top';

      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.fillText(item.indexLabel, leftX, y);

      ctx.font = monoBoldFont;
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'right';
      const amtText = item.signedAmountText;
      const amtWidth = ctx.measureText(amtText).width;
      ctx.fillText(amtText, rightX, y);

      ctx.font = monoFont;
      const titleStartX = leftX + 24;
      const maxTitleW = Math.max(80, contentW - 24 - amtWidth - 18);
      const fittedTitle = truncateTextToWidth(ctx, item.title, maxTitleW);
      ctx.fillStyle = palette.ink;
      ctx.textAlign = 'left';
      ctx.fillText(fittedTitle, titleStartX, y);

      const titleEndX = titleStartX + ctx.measureText(fittedTitle).width + 6;
      const dotsEndX = rightX - amtWidth - 8;
      if (dotsEndX - titleEndX > 10) {
        ctx.save();
        ctx.strokeStyle = palette.subtleLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([1.5, 4]);
        ctx.beginPath();
        ctx.moveTo(titleEndX, y + 10);
        ctx.lineTo(dotsEndX, y + 10);
        ctx.stroke();
        ctx.restore();
      }

      if (item.subLabel) {
        ctx.font =
          '400 9.5px "Prompt", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = palette.muted;
        ctx.textAlign = 'left';
        const fittedSub = truncateTextToWidth(
          ctx,
          item.subLabel,
          contentW - 28
        );
        ctx.fillText(fittedSub, titleStartX, y + 16);
      }

      y += itemRowH;
    });
  }

  y += 4;
  drawDoubleRule(ctx, leftX, rightX, y, palette.subtleLine);
  y += 14;

  if (isLastFooter) {
    ctx.font = monoFont;
    ctx.textBaseline = 'top';

    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.fillText('ITEM COUNT', leftX, y);
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'right';
    ctx.fillText(String(receipt.transactionCount), rightX, y);
    y += 20;

    if (
      receipt.billTypeLabel.includes('&') ||
      receipt.billTypeLabel.includes('ALL')
    ) {
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.fillText('INCOME', leftX, y);
      ctx.fillStyle = '#15803D';
      ctx.textAlign = 'right';
      ctx.fillText(receipt.incomeText, rightX, y);
      y += 19;

      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'left';
      ctx.fillText('EXPENSE', leftX, y);
      ctx.fillStyle = '#BE123C';
      ctx.textAlign = 'right';
      ctx.fillText(receipt.expenseText, rightX, y);
      y += 21;
    }

    ctx.font =
      '700 15px "Prompt", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'left';
    ctx.fillText(receipt.primaryTotalLabel, leftX, y);
    ctx.textAlign = 'right';
    ctx.fillText(receipt.primaryTotalText, rightX, y);
    y += 28;

    drawDashedRule(ctx, leftX, rightX, y, palette.subtleLine);
    y += 16;

    drawBarcode(
      ctx,
      receipt.barcodeDigits,
      centerX,
      y,
      contentW * 0.84,
      44,
      palette.ink
    );
    y += 72;

    ctx.font =
      '500 10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.fillText(
      `PRINTED ${receipt.printedAtText.toUpperCase()}  ·  KEEP GOING`,
      centerX,
      y
    );
    y += 16;

    ctx.font =
      'italic 400 13px "PP Editorial New", "PPEditorialNew-Italic", Georgia, serif';
    ctx.fillStyle = palette.ink;
    ctx.fillText('thank you · silkysolace.', centerX, y);
  } else {
    ctx.font = monoFont;
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`PAGE ${activePage.pageNumber} SUBTOTAL`, leftX, y);
    ctx.fillStyle = palette.ink;
    ctx.textAlign = 'right';
    ctx.fillText(activePage.pageSubtotalText, rightX, y);
    y += 26;

    drawDashedRule(ctx, leftX, rightX, y, palette.subtleLine);
    y += 10;

    ctx.font =
      '500 10px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = palette.muted;
    ctx.textAlign = 'center';
    ctx.fillText(
      `✂  CONTINUED ON PAGE ${activePage.pageNumber + 1} / ${totalPages}`,
      centerX,
      y
    );
  }

  ctx.restore();

  ctx.save();
  buildSerratedPaperPath(ctx, outerPad, outerPad, paperW, paperH, 12, 7);
  ctx.strokeStyle = 'rgba(24, 24, 27, 0.09)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  return canvas;
}

function buildBaseReceiptFilename(receipt: BuiltReceiptData): string {
  const cleanDate = receipt.dateRangeLabel
    .replace(/[^a-zA-Z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  return `silkysolace-receipt-${cleanDate || 'bill'}`;
}

function triggerDownloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function downloadReceiptPng(
  receipt: BuiltReceiptData,
  opts: RenderReceiptCanvasOptions & { filename?: string } = {}
): Promise<string> {
  const canvas = await renderReceiptToCanvas(receipt, opts);
  const dataUrl = canvas.toDataURL('image/png');

  const suffix =
    opts.pageIndex === 'all'
      ? 'full'
      : `page-${(typeof opts.pageIndex === 'number' ? opts.pageIndex : 0) + 1}`;
  const filename =
    opts.filename || `${buildBaseReceiptFilename(receipt)}-${suffix}.png`;

  triggerDownloadDataUrl(dataUrl, filename);
  return dataUrl;
}

export async function downloadAllReceiptPagesPng(
  receipt: BuiltReceiptData
): Promise<number> {
  const base = buildBaseReceiptFilename(receipt);
  const count = Math.max(1, receipt.pages.length);

  for (let i = 0; i < count; i += 1) {
    const canvas = await renderReceiptToCanvas(receipt, { pageIndex: i });
    const dataUrl = canvas.toDataURL('image/png');
    triggerDownloadDataUrl(dataUrl, `${base}-page-${i + 1}-of-${count}.png`);
    if (i < count - 1) {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 180);
      });
    }
  }

  return count;
}