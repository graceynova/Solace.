export type LanguageCode = 'th' | 'en';
export type AppLanguage = LanguageCode;

export type TransactionType = 'income' | 'expense' | 'transfer';

export type AccountKind = 'bank' | 'cash' | 'ewallet' | 'credit_card';

export type CardSubKind = AccountKind | 'debit_card';

export type CardColorMode = 'solid' | 'gradient';

export type CardFinishEffect =
  | 'none'
  | 'sand_glitter'
  | 'holo_sparkle'
  | 'cold_foil'
  | 'brushed_prism'
  | 'crystal_facet';

export type CategoryKind = 'income' | 'expense' | 'both';

export type BillingCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export type DebtStatus = 'active' | 'paid_off' | 'paused';
export type SubscriptionStatus = 'active' | 'paused' | 'inactive';
export type SinkingFundStatus = 'active' | 'completed' | 'paused';
export type InsuranceStatus = 'active' | 'inactive';

export interface FinanceProfile {
  id: string;
  name: string;
  subtitle?: string;
  baseCurrency: string; // e.g. 'THB', 'USD', 'EUR', 'GBP'
  language: LanguageCode;
  carryOverEnabled: boolean;
}

export interface FinanceAccount {
  id: string;
  profileId: string;
  name: string;
  kind: AccountKind;
  cardSubKind?: CardSubKind; // แยกประเภทบัตรเดบิตออกจากบัญชีธนาคารปกติ
  linkedAccountId?: string; // ID ของบัญชีธนาคารที่บัตรเดบิตใบนี้เชื่อมอยู่
  cardFinish?: CardFinishEffect;
  colorMode?: CardColorMode; // 'solid' หรือ 'gradient'
  accentColor?: string; // สีหลักของบัตร (หรือสีที่ 1 ของ Gradient)
  accentColor2?: string; // สีที่ 2 ของ Gradient
  accentColor3?: string; // สีที่ 3 ของ Gradient
  gradientAngle?: number; // องศาการไล่เฉดสี (เช่น 135)
  textColor?: string; // สีตัวหนังสือบนบัตร (ค่าว่าง = อัตโนมัติ)
  last4?: string; // เลขท้าย 4 ตัวของบัตร/บัญชี
  expiry?: string; // วันหมดอายุบัตร (MM/YY)
  currency: string;
  balance: number; // ยอดคงเหลือปัจจุบัน (หรือยอดใช้ไปสำหรับ credit_card)
  creditLimit?: number;
  iconType: 'preset' | 'custom';
  iconValue: string; // preset key or data URL / image URL
  archived?: boolean;
}

export interface FinanceCategory {
  id: string;
  profileId: string;
  name: string;
  nameEn?: string;
  type: CategoryKind;
  iconType: 'preset' | 'custom';
  iconValue: string; // emoji/preset key or data URL
  color?: string;
}

export interface BehaviorTag {
  id: string;
  profileId: string;
  name: string;
  color?: string;
}

export interface FinanceTransaction {
  id: string;
  profileId: string;
  type: TransactionType;
  amount: number; // ยอดในสกุลเงินของรายการ
  currency: string;
  exchangeRateToBase: number; // 1 หน่วย tx.currency เท่ากับกี่ baseCurrency
  baseAmount: number; // amount * exchangeRateToBase
  accountId: string;
  toAccountId?: string; // ใช้เมื่อ type === 'transfer'
  categoryId: string;
  tagIds: string[];
  date: string; // YYYY-MM-DD (รองรับย้อนหลัง วันนี้ และล่วงหน้า)
  time?: string; // HH:mm
  note?: string;
  receiptImages?: string[];
  createdAt: string;
}

export interface BudgetTarget {
  id: string;
  profileId: string;
  categoryId: string;
  kind: 'income' | 'expense';
  monthlyAmount: number; // งบต่อเดือน (expense) หรือเป้ารายเดือน (income)
  monthlyLimit?: number; // Alias สำหรับคอมโพเนนต์ที่อ้างอิงชื่อเดิม
  targetTotal?: number; // เป้าสะสมรวม (optional)
  targetDate?: string; // วันที่ตั้งเป้า (YYYY-MM-DD หรือ YYYY-MM)
  note?: string;
}

export type BudgetTargetItem = BudgetTarget;

export interface EstimateSubItem {
  id: string;
  label: string;
  amount: number;
}

export type MonthlyEstimateSubItem = EstimateSubItem;

export interface MonthlyEstimateGroup {
  id: string;
  profileId: string;
  title: string;
  kind: 'income' | 'expense';
  items: EstimateSubItem[];
}

/* ==================== 4 ระบบใหม่: Debt, Subscription, Sinking Fund, Insurance ==================== */

export interface DebtItem {
  id: string;
  profileId: string;
  name: string; // เช่น ผ่อน iPad 0%, กยศ., ผ่อนรถ
  lender?: string; // เช่น SPayLater, KBank, เพื่อน
  currency: string;
  totalAmount: number; // ยอดหนี้ทั้งหมดตั้งต้น
  remainingAmount: number; // ยอดหนี้คงเหลือที่ยังไม่ปิด
  monthlyPayment: number; // ค่างวดที่จ่ายต่อเดือน
  totalInstallments?: number; // จำนวนงวดทั้งหมด (เช่น 10)
  paidInstallments?: number; // จำนวนงวดที่จ่ายไปแล้ว (เช่น 3)
  nextDueDate?: string; // วันครบกำหนดชำระถัดไป (YYYY-MM-DD)
  includeInNetWorth: boolean; // true = หักออกจาก Total Net Worth, false = รวมอยู่ในบัตรเครดิตแล้วไม่หักซ้ำ
  linkedCategoryId?: string; // ผูก Category เวลาบันทึกจ่ายค่างวด (optional)
  linkedAccountId?: string; // บัญชีที่หักจ่ายประจำ (optional)
  status: DebtStatus;
  note?: string;
  createdAt: string;
}

export interface SubscriptionItem {
  id: string;
  profileId: string;
  name: string; // เช่น Netflix, iCloud+, Spotify
  amount: number;
  currency: string;
  cycle: BillingCycle;
  status: SubscriptionStatus; // 'active' | 'paused' | 'inactive'
  nextBillingDate: string; // YYYY-MM-DD
  linkedCategoryId?: string; // ผูก Category เช่น Membership (optional)
  linkedAccountId?: string;
  note?: string;
  createdAt: string;
}

export interface SinkingFundItem {
  id: string;
  profileId: string;
  name: string; // เช่น ทริปญี่ปุ่น, ค่าซ่อมรถ, กองทุนฉุกเฉิน
  currency: string;
  targetAmount: number; // เป้าหมายรวม
  savedAmount: number; // ยอดที่กัน/เก็บไว้แล้ว
  targetDate?: string; // วันที่ต้องใช้เงิน (YYYY-MM-DD) เพื่อคำนวณยอดเก็บต่อเดือน
  linkedAccountId?: string; // บัญชีที่กันเงินเก็บไว้ (optional)
  linkedCategoryId?: string; // หมวดหมู่เมื่อนำเงินในกระปุกไปจ่ายจริง (optional)
  status: SinkingFundStatus;
  note?: string;
  createdAt: string;
}

export interface InsuranceItem {
  id: string;
  profileId: string;
  name: string; // เช่น ประกันสุขภาพ, ประกันรถยนต์ชั้น 1
  provider?: string; // เช่น AIA, เมืองไทยประกันชีวิต
  policyNumber?: string;
  currency: string;
  premiumAmount: number; // ค่าเบี้ยประกันต่อรอบ
  cycle: BillingCycle; // มักเป็น 'yearly' | 'monthly' | 'quarterly'
  status: InsuranceStatus; // 'active' | 'inactive'
  renewalDate: string; // วันต่ออายุถัดไป (YYYY-MM-DD)
  coverageAmount?: number; // วงเงินคุ้มครอง (optional)
  cashValue?: number; // มูลค่าสะสมกรณีประกันออมทรัพย์ (optional)
  includeCashValueInNetWorth?: boolean; // บวกมูลค่าสะสมเข้า Net Worth หรือไม่
  linkedCategoryId?: string; // ผูก Category ตอนจ่ายเบี้ยจริง (optional)
  linkedAccountId?: string;
  note?: string;
  createdAt: string;
}

export interface FinanceState {
  activeProfileId: string;
  profiles: FinanceProfile[];
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  tags: BehaviorTag[];
  transactions: FinanceTransaction[];
  budgets: BudgetTarget[];
  estimates: MonthlyEstimateGroup[];
  debts?: DebtItem[];
  subscriptions?: SubscriptionItem[];
  sinkingFunds?: SinkingFundItem[];
  insurances?: InsuranceItem[];
  exchangeRatesToTHB: Record<string, number>; // 1 unit of currency = X THB
}

export interface BudgetProgressSummary {
  budget: BudgetTarget;
  actualMonthly: number;
  cumulativeTotal: number;
  remaining: number;
  progressRatio: number;
  toTargetRemaining: number | null;
}