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

export type BudgetPeriodMode = 'weekly' | 'monthly' | 'yearly';

export type SavingsPlanType = 'fixed' | 'increment' | 'flexible';
export type SavingsFrequency = 'daily' | 'weekly' | 'monthly';
export type SavingsPlanStatus = 'active' | 'completed' | 'paused';

export interface FinanceProfile {
  id: string;
  name: string;
  subtitle?: string;
  baseCurrency: string; // e.g. 'THB', 'USD', 'EUR', 'GBP'
  language: LanguageCode;
  carryOverEnabled: boolean;
  avatarUrl?: string; // รูปโปรไฟล์วงกลม (ซิงก์ข้ามอุปกรณ์)
  cutoutAvatarUrl?: string; // รูป Cutout PNG ข้างอีเมล (ซิงก์ข้ามอุปกรณ์)
  bigFloatingAvatarUrl?: string; // รูป Big Floating Avatar ตัวใหญ่ (ซิงก์ข้ามอุปกรณ์)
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
  bankLogoUrl?: string; // โลโก้ธนาคาร/กระเป๋าเงิน (preset key เช่น 'bank:kbank' หรือ data URL / image URL)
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
  inUse?: boolean; // true หรือ undefined = แสดงในหน้า Transaction (In use), false = เก็บในคลัง Not used
  sortOrder?: number; // ลำดับการแสดงผลในโซน In use (รองรับ Drag & Drop Reorder)
  presetKey?: string; // รหัสอ้างอิงหมวดหมู่สำเร็จรูป (ป้องกันการสร้างซ้ำเมื่อย้ายเข้า-ออก)
}

export interface FinanceSubCategory {
  id: string;
  parentCategoryId: string;
  profileId: string;
  name: string;
  nameEn?: string;
  iconType?: 'preset' | 'custom';
  iconValue?: string;
  color?: string;
  sortOrder?: number;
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
  subCategoryId?: string; // หมวดหมู่ย่อย (optional)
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

export interface OverallBudgetConfig {
  id: string;
  profileId: string;
  kind: 'expense' | 'income';
  monthlyAmount: number; // ฐานงบรายเดือน (จะสเกลเป็น Week / Year อัตโนมัติ)
  updatedAt: string;
}

export interface SavingsPlanDeposit {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  installmentIndex?: number; // งวดที่ 1..N (สำหรับ fixed / increment)
  accountId?: string; // บัญชีปลายทางที่ออมเข้า (ว่าง = ไม่ผูกบัญชีส่วนตัว)
  note?: string;
  createdAt: string;
}

export interface SavingsPlanItem {
  id: string;
  profileId: string;
  name: string;
  icon: string; // Emoji หรือรูปไอคอน
  planType: SavingsPlanType; // 'fixed' | 'increment' | 'flexible'
  currency: string;
  targetAmount: number; // เป้าหมายรวมทั้งหมด
  savedAmount: number; // ยอดที่ออมสะสมได้แล้ว
  frequency?: SavingsFrequency; // 'daily' | 'weekly' | 'monthly' (สำหรับ fixed / increment)
  totalInstallments?: number; // จำนวนงวดทั้งหมด (สำหรับ fixed / increment)
  initialAmount?: number; // ยอดงวดแรก (สำหรับ increment)
  incrementStep?: number; // ยอดที่เพิ่มขึ้นทุกงวด (สำหรับ increment)
  fixedInstallmentAmount?: number; // ยอดออมต่องวด (สำหรับ fixed)
  startDate: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD (คำนวณหรือกำหนดวันสิ้นสุด)
  linkedAccountId?: string; // บัญชีที่ผูกออมประจำ (ว่าง = ไม่ผูกบัญชีส่วนตัว)
  status: SavingsPlanStatus;
  deposits: SavingsPlanDeposit[];
  note?: string;
  createdAt: string;
}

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

/* ==================== 4 ระบบเสริม: Debt, Subscription, Sinking Fund, Insurance ==================== */

export interface DebtItem {
  id: string;
  profileId: string;
  name: string;
  lender?: string;
  currency: string;
  totalAmount: number;
  remainingAmount: number;
  monthlyPayment: number;
  totalInstallments?: number;
  paidInstallments?: number;
  nextDueDate?: string;
  includeInNetWorth: boolean;
  linkedCategoryId?: string;
  linkedAccountId?: string;
  status: DebtStatus;
  note?: string;
  createdAt: string;
}

export interface SubscriptionItem {
  id: string;
  profileId: string;
  name: string;
  amount: number;
  currency: string;
  cycle: BillingCycle;
  status: SubscriptionStatus;
  nextBillingDate: string;
  linkedCategoryId?: string;
  linkedAccountId?: string;
  note?: string;
  createdAt: string;
}

export interface SinkingFundItem {
  id: string;
  profileId: string;
  name: string;
  currency: string;
  targetAmount: number;
  savedAmount: number;
  targetDate?: string;
  linkedAccountId?: string;
  linkedCategoryId?: string;
  status: SinkingFundStatus;
  note?: string;
  createdAt: string;
}

export interface InsuranceItem {
  id: string;
  profileId: string;
  name: string;
  provider?: string;
  policyNumber?: string;
  currency: string;
  premiumAmount: number;
  cycle: BillingCycle;
  status: InsuranceStatus;
  renewalDate: string;
  coverageAmount?: number;
  cashValue?: number;
  includeCashValueInNetWorth?: boolean;
  linkedCategoryId?: string;
  linkedAccountId?: string;
  note?: string;
  createdAt: string;
}

export interface FinanceState {
  activeProfileId: string;
  profiles: FinanceProfile[];
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  subCategories?: FinanceSubCategory[];
  tags: BehaviorTag[];
  transactions: FinanceTransaction[];
  budgets: BudgetTarget[];
  overallBudgets?: OverallBudgetConfig[];
  savingsPlans?: SavingsPlanItem[];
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