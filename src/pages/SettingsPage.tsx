import React, { useMemo, useState } from 'react';
import { DropdownSelect } from '../components/DropdownSelect';
import { SmoothReveal } from '../components/motion/SmoothReveal';
import { TransactionExcelPanel } from '../components/TransactionExcelPanel';
import { UnifiedDeckZone } from '../components/UnifiedDeckZone';
import { useFinance } from '../store/financeStore';
import { LanguageCode } from '../types/finance';
import { t } from '../utils/i18n';
import { getStaggerDelay } from '../utils/motion';
import {
  AppPreferences,
  DecimalPlacesOption,
  FirstDayOfWeekOption,
  loadAppPreferences,
  saveAppPreferences,
  ThousandsSeparatorOption,
} from '../utils/preferences';

export const SettingsPage: React.FC = () => {
  const {
    state,
    activeProfile,
    setLanguage,
    setBaseCurrency,
    setCarryOverEnabled,
    exportStateJson,
    importStateJson,
    resetDemoData,
  } = useFinance();

  const lang: LanguageCode = activeProfile.language;

  const [prefs, setPrefs] = useState<AppPreferences>(() =>
    loadAppPreferences()
  );

  const updatePreference = <K extends keyof AppPreferences>(
    key: K,
    value: AppPreferences[K]
  ) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    saveAppPreferences(next);
  };

  const [importText, setImportText] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [feedbackKind, setFeedbackKind] = useState<'ok' | 'err'>('ok');

  const currencies = useMemo(() => {
    const keys = Object.keys(state.exchangeRatesToTHB);
    return keys.includes(activeProfile.baseCurrency)
      ? keys
      : [activeProfile.baseCurrency, ...keys];
  }, [state.exchangeRatesToTHB, activeProfile.baseCurrency]);

  const handleExport = () => {
    const json = exportStateJson();
    setImportText(json);
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `grace-finance-backup-${activeProfile.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // fallback to text area
    }
    setFeedbackKind('ok');
    setFeedbackMsg(
      lang === 'th'
        ? 'ส่งออกข้อมูล JSON เรียบร้อยแล้วครับ'
        : 'Exported JSON backup.'
    );
  };

  const handleImportJson = () => {
    const res = importStateJson(importText);
    if (res.ok) {
      setFeedbackKind('ok');
      setFeedbackMsg(
        lang === 'th'
          ? 'นำเข้าข้อมูลเรียบร้อยแล้วครับ'
          : 'Imported backup successfully.'
      );
    } else {
      setFeedbackKind('err');
      setFeedbackMsg(
        res.error ||
          (lang === 'th' ? 'ไฟล์หรือข้อมูล JSON ไม่ถูกต้องครับ' : 'Invalid JSON')
      );
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
        const res = importStateJson(reader.result);
        if (res.ok) {
          setFeedbackKind('ok');
          setFeedbackMsg(
            lang === 'th'
              ? 'นำเข้าไฟล์สำรองข้อมูลเรียบร้อยแล้วครับ'
              : 'Imported backup file successfully.'
          );
        } else {
          setFeedbackKind('err');
          setFeedbackMsg(
            res.error ||
              (lang === 'th' ? 'ไม่สามารถนำเข้าไฟล์นี้ได้ครับ' : 'Import failed')
          );
        }
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6 pb-28 lg:pb-8">
      {/* Header */}
      <SmoothReveal delayMs={getStaggerDelay(0)} immediate>
        <div className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8">
          <p className="text-xs uppercase tracking-wider text-[#71717A]">
            {activeProfile.name}
          </p>
          <h1 className="text-2xl sm:text-3xl tracking-tight text-[#18181B] mt-0.5">
            {t(lang, 'settings')}
          </h1>
          <p className="text-xs sm:text-sm text-[#71717A] mt-1 leading-relaxed text-balance">
            {lang === 'th'
              ? 'ตั้งค่าภาษา สกุลเงินหลัก การยกยอดคงเหลือ การแสดงผลตัวเลข หมวดหมู่ และสำรองข้อมูล'
              : 'Configure language, base currency, preferences, categories, tags, FX rates & backup'}
          </p>
        </div>
      </SmoothReveal>

      {feedbackMsg && (
        <SmoothReveal delayMs={getStaggerDelay(1)}>
          <div
            className={`rounded-2xl bg-white ring-1 ring-[#18181B]/8 px-4 py-3 text-xs ${
              feedbackKind === 'ok' ? 'text-[#15803D]' : 'text-[#E11D48]'
            }`}
          >
            {feedbackMsg}
          </div>
        </SmoothReveal>
      )}

      {/* Row 2: Side-by-Side Cards */}
      <SmoothReveal delayMs={getStaggerDelay(2)} className="relative z-20">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Left Card: Language, Base Currency & Carry Over */}
          <section className="xl:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
            <h2 className="text-base sm:text-lg text-[#18181B] leading-snug text-balance">
              {lang === 'th'
                ? 'ภาษา สกุลเงินหลัก และการยกยอดคงเหลือ'
                : 'Language, Base\u00A0Currency & Carry\u00A0Over'}
            </h2>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-[#F7F7F6] p-4 space-y-2">
                  <label className="block text-xs text-[#71717A]">
                    {lang === 'th' ? 'ภาษาของแอป' : 'App Language'}
                  </label>
                  <DropdownSelect
                    value={lang}
                    onChange={(val) => setLanguage(val as LanguageCode)}
                    ariaLabel="Language"
                    options={[
                      { value: 'th', label: 'ภาษาไทย (TH)' },
                      { value: 'en', label: 'English (EN)' },
                    ]}
                  />
                </div>

                <div className="rounded-2xl bg-[#F7F7F6] p-4 space-y-2">
                  <label className="block text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'สกุลเงินหลัก (Base Currency)'
                      : 'Base Currency'}
                  </label>
                  <DropdownSelect
                    value={activeProfile.baseCurrency}
                    onChange={(val) => setBaseCurrency(val)}
                    ariaLabel="Base Currency"
                    options={currencies.map((code) => ({
                      value: code,
                      label: code === 'THB' ? '฿ (THB)' : code,
                    }))}
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#F7F7F6] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-[#18181B]">{t(lang, 'carryOver')}</p>
                  <p className="text-xs text-[#71717A] mt-0.5 leading-snug">
                    {lang === 'th'
                      ? 'ยกยอดสุทธิเดือนก่อนมาคำนวณเดือนถัดไป'
                      : 'Carry previous net balance forward'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setCarryOverEnabled(!activeProfile.carryOverEnabled)
                  }
                  className={`rounded-full px-4 py-1.5 text-xs cursor-pointer shrink-0 ${
                    activeProfile.carryOverEnabled
                      ? 'gf-tactile-dark'
                      : 'gf-tactile-light text-[#71717A]'
                  }`}
                >
                  {activeProfile.carryOverEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </section>

          {/* Right Card: Preference Settings */}
          <section className="xl:col-span-6 rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
            <h2 className="text-base sm:text-lg text-[#18181B] leading-snug text-balance">
              {lang === 'th'
                ? 'การตั้งค่าการแสดงผล (Preference\u00A0Settings)'
                : 'Preference Settings'}
            </h2>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. Thousands separator */}
                <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2">
                  <label className="block text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'ตัวคั่นหลักพัน'
                      : 'Thousands separator'}
                  </label>
                  <DropdownSelect
                    value={prefs.thousandsSeparator}
                    onChange={(val) =>
                      updatePreference(
                        'thousandsSeparator',
                        val as ThousandsSeparatorOption
                      )
                    }
                    ariaLabel="Thousands separator"
                    options={[
                      { value: 'comma', label: '1,000.00 (Comma)' },
                      { value: 'dot', label: '1.000,00 (Dot)' },
                      { value: 'space', label: '1 000.00 (Space)' },
                      { value: 'none', label: '1000.00 (None)' },
                    ]}
                  />
                </div>

                {/* 2. Decimal places */}
                <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2">
                  <label className="block text-xs text-[#71717A]">
                    {lang === 'th' ? 'ตำแหน่งทศนิยม' : 'Decimal places'}
                  </label>
                  <DropdownSelect
                    value={String(prefs.decimalPlaces)}
                    onChange={(val) =>
                      updatePreference(
                        'decimalPlaces',
                        (Number(val) === 0 ? 0 : 2) as DecimalPlacesOption
                      )
                    }
                    ariaLabel="Decimal places"
                    options={[
                      {
                        value: '2',
                        label:
                          lang === 'th' ? '2 ตำแหน่ง (.00)' : '2 places (.00)',
                      },
                      {
                        value: '0',
                        label:
                          lang === 'th'
                            ? 'ไม่มีทศนิยม (0)'
                            : '0 places (Integer)',
                      },
                    ]}
                  />
                </div>

                {/* 3. First Day of Week */}
                <div className="rounded-2xl bg-[#F7F7F6] p-3.5 space-y-2">
                  <label className="block text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'วันแรกของสัปดาห์'
                      : 'First Day of Week'}
                  </label>
                  <DropdownSelect
                    value={String(prefs.firstDayOfWeek)}
                    onChange={(val) =>
                      updatePreference(
                        'firstDayOfWeek',
                        (Number(val) === 1 ? 1 : 0) as FirstDayOfWeekOption
                      )
                    }
                    ariaLabel="First Day of Week"
                    options={[
                      {
                        value: '0',
                        label: lang === 'th' ? 'วันอาทิตย์ (Sun)' : 'Sunday',
                      },
                      {
                        value: '1',
                        label: lang === 'th' ? 'วันจันทร์ (Mon)' : 'Monday',
                      },
                    ]}
                  />
                </div>
              </div>

              {/* 4. Include Future bills */}
              <div className="rounded-2xl bg-[#F7F7F6] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-[#18181B]">
                    {lang === 'th'
                      ? 'รวมรายการล่วงหน้าในยอดสรุป'
                      : 'Include Future bills'}
                  </p>
                  <p className="text-xs text-[#71717A] mt-0.5 leading-snug">
                    {lang === 'th'
                      ? 'นับรายการที่ลงวันที่ล่วงหน้าเข้าในยอดรายรับ-รายจ่ายและงบประมาณ'
                      : 'Include scheduled future-dated items in monthly totals and budgets'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updatePreference(
                      'includeFutureBills',
                      !prefs.includeFutureBills
                    )
                  }
                  className={`rounded-full px-4 py-1.5 text-xs cursor-pointer shrink-0 ${
                    prefs.includeFutureBills
                      ? 'gf-tactile-dark'
                      : 'gf-tactile-light text-[#71717A]'
                  }`}
                >
                  {prefs.includeFutureBills ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </SmoothReveal>

      {/* Unified Deck Zone: Categories, Behavior Tags & Exchange Rates */}
      <SmoothReveal delayMs={getStaggerDelay(3)} className="relative z-10">
        <UnifiedDeckZone />
      </SmoothReveal>

      {/* Export / Import (JSON + Excel/CSV) & Reset */}
      <SmoothReveal delayMs={getStaggerDelay(4)} className="relative z-0">
        <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg text-[#18181B] leading-snug text-balance">
              {lang === 'th'
                ? 'สำรองข้อมูล / นำเข้าข้อมูล (JSON\u00A0&\u00A0Excel)'
                : 'Backup & Restore (JSON\u00A0&\u00A0Excel)'}
            </h2>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="rounded-xl gf-tactile-dark px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                {lang === 'th' ? 'ส่งออก JSON' : 'Export JSON'}
              </button>

              <label className="inline-flex items-center rounded-xl gf-tactile-light px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap">
                {lang === 'th' ? 'เลือกไฟล์ JSON' : 'Choose JSON File'}
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={resetDemoData}
                className="rounded-xl bg-rose-50 hover:bg-rose-100 text-[#E11D48] px-3.5 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                {lang === 'th' ? 'รีเซ็ตข้อมูลเริ่มต้น' : 'Reset Demo Data'}
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={
              lang === 'th'
                ? 'วาง JSON ที่ต้องการนำเข้า หรือกดปุ่มส่งออก JSON เพื่อดูข้อมูลสำรอง...'
                : 'Paste JSON backup here or click Export JSON...'
            }
            className="w-full rounded-2xl bg-[#F7F7F6] p-3.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 focus:bg-white focus:outline-none"
          />

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleImportJson}
              className="rounded-2xl gf-tactile-dark px-4 py-2 text-xs cursor-pointer whitespace-nowrap"
            >
              {lang === 'th' ? 'นำเข้าจากข้อความ JSON' : 'Import JSON Text'}
            </button>
          </div>

          {/* Export / Import Transactions Excel (.xlsx) & CSV */}
          <TransactionExcelPanel
            onStatusMessage={(kind, msg) => {
              setFeedbackKind(kind);
              setFeedbackMsg(msg);
            }}
          />
        </section>
      </SmoothReveal>
    </div>
  );
};