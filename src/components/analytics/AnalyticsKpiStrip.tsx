import React, { useEffect, useRef } from 'react';
import { LanguageCode } from '../../types/finance';
import { AnalyticsKpiSummary } from '../../utils/analyticsCalc';
import { formatMoney } from '../../utils/financeCalc';
import { DotMatrixMoney } from '../DotMatrixMoney';

interface AnalyticsKpiStripProps {
  kpi: AnalyticsKpiSummary;
  currency: string;
  lang: LanguageCode;
  prevPeriodLabel: string;
}

interface FrostedTiltKpiCardProps {
  label: string;
  valueNode: React.ReactNode;
  valueClassName?: string;
  deltaBadgeNode: React.ReactNode;
  deltaTone: 'good' | 'bad' | 'neutral';
  footerLeft: React.ReactNode;
  footerRight?: React.ReactNode;
  progressPct?: number;
  progressDanger?: boolean;
  tintGradient: string;
  dotColor: string;
}

const FrostedTiltKpiCard: React.FC<FrostedTiltKpiCardProps> = ({
  label,
  valueNode,
  valueClassName = 'text-[#18181B]',
  deltaBadgeNode,
  deltaTone,
  footerLeft,
  footerRight,
  progressPct,
  progressDanger = false,
  tintGradient,
  dotColor,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const tiltRef = useRef<HTMLDivElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleMouseEnter = () => {
    const el = hostRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    boundsRef.current = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    if (tiltRef.current) {
      tiltRef.current.style.transition =
        'transform 90ms cubic-bezier(0.22, 1, 0.36, 1)';
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = '0.9';
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    let bounds = boundsRef.current;
    if (!bounds && hostRef.current) {
      const rect = hostRef.current.getBoundingClientRect();
      bounds = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      boundsRef.current = bounds;
    }
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;

    const relX = e.clientX - bounds.left;
    const relY = e.clientY - bounds.top;
    const nx = Math.max(0, Math.min(1, relX / bounds.width));
    const ny = Math.max(0, Math.min(1, relY / bounds.height));
    const rx = (0.5 - ny) * 8.5;
    const ry = (nx - 0.5) * 10;

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
    }

    rafRef.current = window.requestAnimationFrame(() => {
      if (tiltRef.current) {
        tiltRef.current.style.transform = `rotateX(${rx.toFixed(
          2
        )}deg) rotateY(${ry.toFixed(2)}deg) translate3d(0, -2px, 0)`;
      }
      if (glareRef.current) {
        glareRef.current.style.transform = `translate3d(${relX.toFixed(
          1
        )}px, ${relY.toFixed(1)}px, 0)`;
      }
    });
  };

  const handleMouseLeave = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    boundsRef.current = null;
    if (tiltRef.current) {
      tiltRef.current.style.transition =
        'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
      tiltRef.current.style.transform =
        'rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)';
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = '0';
    }
  };

  const badgeToneClass =
    deltaTone === 'good'
      ? 'bg-emerald-500/12 text-[#15803D] ring-emerald-600/20'
      : deltaTone === 'bad'
        ? 'bg-rose-500/12 text-[#BE123C] ring-rose-600/20'
        : 'bg-white/80 text-[#52525B] ring-[#18181B]/10';

  const cardAcrylicStyle: React.CSSProperties = {
    background: `${tintGradient}, rgba(255, 255, 255, 0.82)`,
    backdropFilter: 'blur(12px) saturate(140%)',
    WebkitBackdropFilter: 'blur(12px) saturate(140%)',
    boxShadow: `
      0 0 0 1px rgba(24, 24, 27, 0.06),
      0 14px 30px -14px rgba(24, 24, 27, 0.14),
      0 3px 0 0 rgba(255, 255, 255, 0.88),
      inset 0 2px 1.5px rgba(255, 255, 255, 0.98),
      inset 1.5px 0 1px rgba(255, 255, 255, 0.85),
      inset 0 -3px 5px rgba(24, 24, 27, 0.04)
    `,
    transform: 'rotateX(0deg) rotateY(0deg) translate3d(0, 0, 0)',
    willChange: 'transform',
  };

  return (
    <div
      ref={hostRef}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ perspective: '1000px' }}
      className="h-full min-w-0"
    >
      <div
        ref={tiltRef}
        style={cardAcrylicStyle}
        className="relative h-full min-w-0 rounded-[26px] border border-white/95 p-5 flex flex-col justify-between space-y-3.5 overflow-hidden select-none"
      >
        {/* แสงสะท้อนอะคริลิคเคลื่อนตามเมาส์ผ่าน GPU */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]"
        >
          <div
            ref={glareRef}
            style={{
              position: 'absolute',
              left: '-120px',
              top: '-120px',
              width: '240px',
              height: '240px',
              borderRadius: '9999px',
              background:
                'radial-gradient(circle, rgba(255,255,255,0.78) 0%, rgba(255,255,255,0.2) 45%, transparent 72%)',
              opacity: 0,
              transition: 'opacity 220ms ease',
              willChange: 'transform, opacity',
            }}
          />
        </div>

        {/* เส้นแสงสันขอบอะคริลิคด้านบน */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-white to-transparent opacity-95"
        />

        {/* แถวหัวข้อ + ป้าย Delta เทียบช่วงก่อนหน้า */}
        <div className="relative z-10 flex items-start justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span
              style={{ backgroundColor: dotColor }}
              className="h-2.5 w-2.5 rounded-full shrink-0 ring-3 ring-white/80"
            />
            <span className="text-xs text-[#52525B] truncate">{label}</span>
          </div>

          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] ring-1 tabular-nums ${badgeToneClass}`}
          >
            {deltaBadgeNode}
          </span>
        </div>

        {/* ตัวเลขหลัก */}
        <div className="relative z-10 min-w-0">
          <div
            className={`text-2xl sm:text-[26px] tracking-tight tabular-nums truncate leading-tight ${valueClassName}`}
          >
            {valueNode}
          </div>
        </div>

        {/* แถบล่าง (Daily Pace Bar หรือข้อความเทียบช่วงก่อนหน้า) */}
        <div className="relative z-10 space-y-1.5 pt-1 border-t border-[#18181B]/6">
          {typeof progressPct === 'number' && (
            <div className="h-1.5 w-full rounded-full bg-white/85 ring-1 ring-[#18181B]/6 overflow-hidden">
              <div
                style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
                className={`h-full rounded-full transition-all duration-300 ${
                  progressDanger ? 'bg-[#E11D48]' : 'bg-[#18181B]'
                }`}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px] text-[#71717A] tabular-nums">
            <span className="truncate">{footerLeft}</span>
            {footerRight && <span className="shrink-0">{footerRight}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};

function renderDeltaPillNode(
  deltaPct: number | null,
  lang: LanguageCode
): React.ReactNode {
  if (deltaPct === null) {
    return lang === 'th' ? 'ใหม่' : 'New';
  }
  if (Math.abs(deltaPct) < 0.05) {
    return <DotMatrixMoney value="0%" />;
  }
  const sign = deltaPct > 0 ? '+' : '';
  return <DotMatrixMoney value={`${sign}${deltaPct.toFixed(1)}%`} />;
}

export const AnalyticsKpiStrip: React.FC<AnalyticsKpiStripProps> = ({
  kpi,
  currency,
  lang,
  prevPeriodLabel,
}) => {
  const locale = lang === 'th' ? 'th-TH' : 'en-US';

  const incomeTone: 'good' | 'bad' | 'neutral' =
    kpi.incomeDeltaPct === null || Math.abs(kpi.incomeDeltaPct) < 0.05
      ? 'neutral'
      : kpi.incomeDeltaPct > 0
        ? 'good'
        : 'bad';

  const expenseTone: 'good' | 'bad' | 'neutral' =
    kpi.expenseDeltaPct === null || Math.abs(kpi.expenseDeltaPct) < 0.05
      ? 'neutral'
      : kpi.expenseDeltaPct < 0
        ? 'good'
        : 'bad';

  const netTone: 'good' | 'bad' | 'neutral' =
    kpi.netCashFlow > kpi.prevNetCashFlow
      ? 'good'
      : kpi.netCashFlow < kpi.prevNetCashFlow
        ? 'bad'
        : 'neutral';

  const savingsTone: 'good' | 'bad' | 'neutral' =
    Math.abs(kpi.savingsRateDiffPts) < 0.1
      ? 'neutral'
      : kpi.savingsRateDiffPts > 0
        ? 'good'
        : 'bad';

  const savingsDiffText =
    Math.abs(kpi.savingsRateDiffPts) < 0.1
      ? '0 pt'
      : `${kpi.savingsRateDiffPts > 0 ? '+' : ''}${kpi.savingsRateDiffPts.toFixed(
          1
        )} pt`;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
      {/* 1. รายรับรวม */}
      <FrostedTiltKpiCard
        label={lang === 'th' ? 'รายรับรวม' : 'Total Income'}
        valueNode={
          <DotMatrixMoney
            value={`+${formatMoney(kpi.income, currency, locale)}`}
          />
        }
        valueClassName="text-[#15803D]"
        deltaBadgeNode={renderDeltaPillNode(kpi.incomeDeltaPct, lang)}
        deltaTone={incomeTone}
        footerLeft={`${lang === 'th' ? 'เทียบ' : 'vs'} ${prevPeriodLabel}`}
        footerRight={
          <DotMatrixMoney
            value={formatMoney(kpi.prevIncome, currency, locale)}
          />
        }
        tintGradient="radial-gradient(95% 85% at 88% 14%, rgba(167, 243, 208, 0.45) 0%, transparent 62%)"
        dotColor="#22C55E"
      />

      {/* 2. รายจ่ายรวม + ค่าเฉลี่ยรายวันเทียบงบ */}
      <FrostedTiltKpiCard
        label={lang === 'th' ? 'รายจ่ายรวม' : 'Total Expense'}
        valueNode={
          <DotMatrixMoney
            value={`-${formatMoney(kpi.expense, currency, locale)}`}
          />
        }
        valueClassName="text-[#E11D48]"
        deltaBadgeNode={renderDeltaPillNode(kpi.expenseDeltaPct, lang)}
        deltaTone={expenseTone}
        footerLeft={
          <>
            {lang === 'th' ? 'เฉลี่ย ' : 'Avg '}
            <DotMatrixMoney
              value={formatMoney(kpi.dailyAverageExpense, currency, locale)}
            />
            {lang === 'th' ? '/วัน' : '/day'}
          </>
        }
        footerRight={
          kpi.dailyBudgetTarget > 0 ? (
            <>
              {lang === 'th' ? 'งบ ' : 'Cap '}
              <DotMatrixMoney
                value={formatMoney(kpi.dailyBudgetTarget, currency, locale)}
              />
              {lang === 'th' ? '/วัน' : '/day'}
            </>
          ) : (
            `${kpi.elapsedDays} ${lang === 'th' ? 'วัน' : 'days'}`
          )
        }
        progressPct={kpi.dailyBudgetTarget > 0 ? kpi.budgetPacePct : undefined}
        progressDanger={kpi.budgetPacePct > 100}
        tintGradient="radial-gradient(95% 85% at 88% 14%, rgba(254, 205, 211, 0.5) 0%, transparent 62%)"
        dotColor="#F43F5E"
      />

      {/* 3. เงินคงเหลือสุทธิ (Net Cash Flow) */}
      <FrostedTiltKpiCard
        label={lang === 'th' ? 'เงินคงเหลือสุทธิ' : 'Net Cash Flow'}
        valueNode={
          <DotMatrixMoney
            value={`${kpi.netCashFlow >= 0 ? '+' : '-'}${formatMoney(
              Math.abs(kpi.netCashFlow),
              currency,
              locale
            )}`}
          />
        }
        valueClassName={
          kpi.netCashFlow >= 0 ? 'text-[#18181B]' : 'text-[#BE123C]'
        }
        deltaBadgeNode={renderDeltaPillNode(kpi.netDeltaPct, lang)}
        deltaTone={netTone}
        footerLeft={`${kpi.txCount} ${lang === 'th' ? 'รายการที่กรอง' : 'filtered items'}`}
        footerRight={
          kpi.netCashFlow >= 0
            ? lang === 'th'
              ? 'เงินเหลือเก็บ'
              : 'Surplus'
            : lang === 'th'
              ? 'รายจ่ายสูงกว่า'
              : 'Deficit'
        }
        tintGradient="radial-gradient(95% 85% at 88% 14%, rgba(199, 210, 254, 0.48) 0%, transparent 62%)"
        dotColor="#6366F1"
      />

      {/* 4. อัตราการออม (Savings Rate — ใช้ฟอนต์ Dot-Matrix ทั้งตัวเลขและ %) */}
      <FrostedTiltKpiCard
        label={lang === 'th' ? 'อัตราการออม' : 'Savings Rate'}
        valueNode={
          <DotMatrixMoney value={`${kpi.savingsRate.toFixed(1)}%`} />
        }
        valueClassName={
          kpi.savingsRate >= 20
            ? 'text-[#15803D]'
            : kpi.savingsRate < 0
              ? 'text-[#E11D48]'
              : 'text-[#18181B]'
        }
        deltaBadgeNode={savingsDiffText}
        deltaTone={savingsTone}
        footerLeft={
          <>
            {lang === 'th' ? 'ช่วงก่อนหน้า: ' : 'Previous: '}
            <DotMatrixMoney value={`${kpi.prevSavingsRate.toFixed(1)}%`} />
          </>
        }
        footerRight={
          kpi.savingsRate >= 20
            ? lang === 'th'
              ? 'ดีมาก'
              : 'Healthy'
            : kpi.savingsRate >= 0
              ? lang === 'th'
                ? 'พอใช้'
                : 'Moderate'
              : lang === 'th'
                ? 'ติดลบ'
                : 'Negative'
        }
        progressPct={Math.max(0, Math.min(100, kpi.savingsRate))}
        progressDanger={kpi.savingsRate < 0}
        tintGradient="radial-gradient(95% 85% at 88% 14%, rgba(253, 230, 138, 0.48) 0%, transparent 62%)"
        dotColor="#F59E0B"
      />
    </div>
  );
};