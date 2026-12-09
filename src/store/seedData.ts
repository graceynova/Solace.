import { FinanceState } from '../types/finance';

export function getCurrentYearMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createSeedFinanceState(): FinanceState {
  const ym = getCurrentYearMonth();
  const today = getTodayDateString();
  const nowIso = new Date().toISOString();

  return {
    activeProfileId: 'prof-personal',
    profiles: [
      {
        id: 'prof-personal',
        name: 'การเงินส่วนตัว',
        subtitle: 'Personal Finance',
        baseCurrency: 'THB',
        carryOverEnabled: true,
        language: 'th',
      },
      {
        id: 'prof-business',
        name: 'ธุรกิจ & ฟรีแลนซ์',
        subtitle: 'Business & Studio',
        baseCurrency: 'THB',
        carryOverEnabled: true,
        language: 'th',
      },
    ],
    accounts: [
      {
        id: 'acc-kbank',
        profileId: 'prof-personal',
        name: 'KBank ออมทรัพย์',
        kind: 'bank',
        currency: 'THB',
        balance: 85000,
        iconType: 'preset',
        iconValue: 'bank',
        accentColor: '#10B981',
      },
      {
        id: 'acc-cash',
        profileId: 'prof-personal',
        name: 'เงินสดพกพา',
        kind: 'cash',
        currency: 'THB',
        balance: 4500,
        iconType: 'preset',
        iconValue: 'cash',
        accentColor: '#F59E0B',
      },
      {
        id: 'acc-cc',
        profileId: 'prof-personal',
        name: 'บัตรเครดิตหลัก',
        kind: 'credit_card',
        currency: 'THB',
        balance: 6200,
        creditLimit: 100000,
        iconType: 'preset',
        iconValue: 'card',
        accentColor: '#6366F1',
      },
      {
        id: 'acc-biz',
        profileId: 'prof-business',
        name: 'บัญชีธุรกิจหลัก',
        kind: 'bank',
        currency: 'THB',
        balance: 240000,
        iconType: 'preset',
        iconValue: 'bank',
        accentColor: '#0EA5E9',
      },
    ],
    categories: [
      {
        id: 'cat-salary',
        profileId: 'prof-personal',
        name: 'เงินเดือน / รายได้ประจำ',
        nameEn: 'Salary & Regular Income',
        type: 'income',
        iconType: 'preset',
        iconValue: 'wallet',
        color: '#10B981',
      },
      {
        id: 'cat-client',
        profileId: 'prof-business',
        name: 'รายได้ลูกค้า / โปรเจกต์',
        nameEn: 'Client & Project Revenue',
        type: 'income',
        iconType: 'preset',
        iconValue: 'briefcase',
        color: '#0EA5E9',
      },
      {
        id: 'cat-food',
        profileId: 'prof-personal',
        name: 'อาหาร & เครื่องดื่ม',
        nameEn: 'Food & Drinks',
        type: 'expense',
        iconType: 'preset',
        iconValue: 'utensils',
        color: '#F97316',
      },
      {
        id: 'cat-housing',
        profileId: 'prof-personal',
        name: 'ที่อยู่อาศัย & ค่าส่วนกลาง',
        nameEn: 'Housing & Utilities',
        type: 'expense',
        iconType: 'preset',
        iconValue: 'home',
        color: '#8B5CF6',
      },
      {
        id: 'cat-transport',
        profileId: 'prof-personal',
        name: 'เดินทาง & รถยนต์',
        nameEn: 'Transport & Commute',
        type: 'expense',
        iconType: 'preset',
        iconValue: 'car',
        color: '#EC4899',
      },
      {
        id: 'cat-saving',
        profileId: 'prof-personal',
        name: 'ออมเงิน & ลงทุน',
        nameEn: 'Savings & Investment',
        type: 'both',
        iconType: 'preset',
        iconValue: 'piggy',
        color: '#14B8A6',
      },
    ],
    tags: [
      { id: 'tag-impulse', profileId: 'prof-personal', name: 'ซื้อแบบ Impulse', color: '#EF4444' },
      { id: 'tag-essential', profileId: 'prof-personal', name: 'จำเป็นต่อการใช้ชีวิต', color: '#10B981' },
      { id: 'tag-work', profileId: 'prof-business', name: 'ใช้ทำงาน / ธุรกิจ', color: '#3B82F6' },
      { id: 'tag-treat', profileId: 'prof-personal', name: 'ให้รางวัลตัวเอง', color: '#F59E0B' },
    ],
    transactions: [
      {
        id: 'tx-1',
        profileId: 'prof-personal',
        type: 'income',
        amount: 45000,
        currency: 'THB',
        exchangeRateToBase: 1,
        baseAmount: 45000,
        accountId: 'acc-kbank',
        categoryId: 'cat-salary',
        tagIds: ['tag-essential'],
        date: `${ym}-01`,
        note: 'เงินเดือนประจำเดือน',
        createdAt: nowIso,
      },
      {
        id: 'tx-2',
        profileId: 'prof-personal',
        type: 'expense',
        amount: 320,
        currency: 'THB',
        exchangeRateToBase: 1,
        baseAmount: 320,
        accountId: 'acc-kbank',
        categoryId: 'cat-food',
        tagIds: ['tag-impulse'],
        date: today,
        note: 'กาแฟและขนมช่วงบ่าย',
        createdAt: nowIso,
      },
      {
        id: 'tx-3',
        profileId: 'prof-business',
        type: 'income',
        amount: 65000,
        currency: 'THB',
        exchangeRateToBase: 1,
        baseAmount: 65000,
        accountId: 'acc-biz',
        categoryId: 'cat-client',
        tagIds: ['tag-work'],
        date: today,
        note: 'รับเงินงวดงานออกแบบ',
        createdAt: nowIso,
      },
    ],
    budgets: [
      {
        id: 'bud-food',
        profileId: 'prof-personal',
        categoryId: 'cat-food',
        kind: 'expense',
        monthlyAmount: 12000,
        targetTotal: 144000,
        note: 'งบค่าอาหารรายเดือน',
      },
      {
        id: 'bud-saving',
        profileId: 'prof-personal',
        categoryId: 'cat-saving',
        kind: 'income',
        monthlyAmount: 15000,
        targetTotal: 300000,
        note: 'เป้าหมายออมเงินสะสม',
      },
    ],
    estimates: [
      {
        id: 'est-inc-1',
        profileId: 'prof-personal',
        title: 'ประมาณการรายรับเดือนนี้',
        kind: 'income',
        items: [
          { id: 'est-i-1', label: 'เงินเดือนหลัก', amount: 45000 },
          { id: 'est-i-2', label: 'รายได้เสริม', amount: 8000 },
        ],
      },
      {
        id: 'est-exp-1',
        profileId: 'prof-personal',
        title: 'ประมาณการรายจ่ายประจำเดือน',
        kind: 'expense',
        items: [
          { id: 'est-e-1', label: 'ค่าเช่า/ที่พัก', amount: 12000 },
          { id: 'est-e-2', label: 'อาหารและเดินทาง', amount: 13500 },
        ],
      },
    ],
    exchangeRatesToTHB: {
      THB: 1,
      USD: 35.5,
      EUR: 38.2,
      GBP: 44.8,
      JPY: 0.23,
      SGD: 26.4,
    },
  };
}