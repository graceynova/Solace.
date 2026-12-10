import { CategoryKind } from '../types/finance';

export interface PresetCategoryTemplate {
  presetKey: string;
  name: string;
  nameEn: string;
  type: Exclude<CategoryKind, 'both'>;
  iconValue: string;
  color: string;
}

export interface CustomIconGroup {
  id: string;
  labelTh: string;
  labelEn: string;
  icons: string[];
}

/**
 * คลังหมวดหมู่สำเร็จรูปสำหรับโซน "ไม่ได้ใช้งาน (Not used)"
 * ผู้ใช้สามารถกด + เพื่อย้ายขึ้นไปใช้งาน (In use) หรือกด - เพื่อเก็บกลับมาที่คลังนี้ได้ตลอดเวลา
 */
export const PRESET_CATEGORY_POOL: PresetCategoryTemplate[] = [
  // ==================== Expense Presets ====================
  {
    presetKey: 'preset-food',
    name: 'อาหาร & เครื่องดื่ม',
    nameEn: 'Food & Drinks',
    type: 'expense',
    iconValue: '🍽️',
    color: '#F97316',
  },
  {
    presetKey: 'preset-coffee',
    name: 'กาแฟ & คาเฟ่',
    nameEn: 'Coffee & Cafe',
    type: 'expense',
    iconValue: '☕',
    color: '#A16207',
  },
  {
    presetKey: 'preset-groceries',
    name: 'ของใช้ & ซูเปอร์มาร์เก็ต',
    nameEn: 'Groceries',
    type: 'expense',
    iconValue: '🛒',
    color: '#10B981',
  },
  {
    presetKey: 'preset-transport',
    name: 'เดินทาง & ค่ารถ',
    nameEn: 'Transport',
    type: 'expense',
    iconValue: '🚕',
    color: '#EC4899',
  },
  {
    presetKey: 'preset-fuel',
    name: 'น้ำมัน & ทางด่วน',
    nameEn: 'Fuel & Toll',
    type: 'expense',
    iconValue: '⛽',
    color: '#6366F1',
  },
  {
    presetKey: 'preset-shopping',
    name: 'ช้อปปิ้ง & เสื้อผ้า',
    nameEn: 'Shopping',
    type: 'expense',
    iconValue: '🛍️',
    color: '#F43F5E',
  },
  {
    presetKey: 'preset-beauty',
    name: 'สกินแคร์ & บิวตี้',
    nameEn: 'Beauty & Care',
    type: 'expense',
    iconValue: '✨',
    color: '#DB2777',
  },
  {
    presetKey: 'preset-housing',
    name: 'ที่พัก & ค่าเช่า',
    nameEn: 'Housing & Rent',
    type: 'expense',
    iconValue: '🏠',
    color: '#8B5CF6',
  },
  {
    presetKey: 'preset-bills',
    name: 'ค่าน้ำ ค่าไฟ & เน็ต',
    nameEn: 'Utilities & Bills',
    type: 'expense',
    iconValue: '⚡',
    color: '#0EA5E9',
  },
  {
    presetKey: 'preset-phone',
    name: 'ค่าโทรศัพท์ & แพ็กเกจ',
    nameEn: 'Phone & Mobile',
    type: 'expense',
    iconValue: '📱',
    color: '#3B82F6',
  },
  {
    presetKey: 'preset-subscription',
    name: 'สมาชิก & แอปรายเดือน',
    nameEn: 'Subscriptions',
    type: 'expense',
    iconValue: '💳',
    color: '#18181B',
  },
  {
    presetKey: 'preset-health',
    name: 'สุขภาพ & ยา',
    nameEn: 'Health & Medical',
    type: 'expense',
    iconValue: '💊',
    color: '#14B8A6',
  },
  {
    presetKey: 'preset-fitness',
    name: 'ฟิตเนส & กีฬา',
    nameEn: 'Fitness & Sport',
    type: 'expense',
    iconValue: '🏃',
    color: '#22C55E',
  },
  {
    presetKey: 'preset-entertainment',
    name: 'บันเทิง & ดูหนัง',
    nameEn: 'Entertainment',
    type: 'expense',
    iconValue: '🎬',
    color: '#A855F7',
  },
  {
    presetKey: 'preset-travel',
    name: 'ท่องเที่ยว & ที่พัก',
    nameEn: 'Travel',
    type: 'expense',
    iconValue: '✈️',
    color: '#0284C7',
  },
  {
    presetKey: 'preset-pet',
    name: 'สัตว์เลี้ยง',
    nameEn: 'Pets',
    type: 'expense',
    iconValue: '🐾',
    color: '#D97706',
  },
  {
    presetKey: 'preset-education',
    name: 'การเรียน & หนังสือ',
    nameEn: 'Education',
    type: 'expense',
    iconValue: '📚',
    color: '#4F46E5',
  },
  {
    presetKey: 'preset-gift',
    name: 'ของขวัญ & บริจาค',
    nameEn: 'Gifts & Charity',
    type: 'expense',
    iconValue: '🎁',
    color: '#E11D48',
  },
  {
    presetKey: 'preset-insurance',
    name: 'ประกัน & ภาษี',
    nameEn: 'Insurance & Tax',
    type: 'expense',
    iconValue: '🛡️',
    color: '#475569',
  },
  {
    presetKey: 'preset-other-exp',
    name: 'รายจ่ายอื่นๆ',
    nameEn: 'Other Expense',
    type: 'expense',
    iconValue: '📦',
    color: '#71717A',
  },

  // ==================== Income Presets ====================
  {
    presetKey: 'preset-salary',
    name: 'เงินเดือน',
    nameEn: 'Salary',
    type: 'income',
    iconValue: '💼',
    color: '#10B981',
  },
  {
    presetKey: 'preset-freelance',
    name: 'งานฟรีแลนซ์ / โปรเจกต์',
    nameEn: 'Freelance & Client',
    type: 'income',
    iconValue: '💻',
    color: '#0EA5E9',
  },
  {
    presetKey: 'preset-business',
    name: 'ยอดขาย & ธุรกิจ',
    nameEn: 'Business Sales',
    type: 'income',
    iconValue: '🏪',
    color: '#6366F1',
  },
  {
    presetKey: 'preset-bonus',
    name: 'โบนัส & ค่าคอมฯ',
    nameEn: 'Bonus & Commission',
    type: 'income',
    iconValue: '🏆',
    color: '#F59E0B',
  },
  {
    presetKey: 'preset-investment',
    name: 'ปันผล & ดอกเบี้ย',
    nameEn: 'Dividends & Yield',
    type: 'income',
    iconValue: '📈',
    color: '#14B8A6',
  },
  {
    presetKey: 'preset-allowance',
    name: 'เงินพิเศษ / ผู้ปกครองให้',
    nameEn: 'Allowance',
    type: 'income',
    iconValue: '🧧',
    color: '#E11D48',
  },
  {
    presetKey: 'preset-refund',
    name: 'เงินคืน & แคชแบ็ก',
    nameEn: 'Refund & Cashback',
    type: 'income',
    iconValue: '💸',
    color: '#22C55E',
  },
  {
    presetKey: 'preset-other-inc',
    name: 'รายรับอื่นๆ',
    nameEn: 'Other Income',
    type: 'income',
    iconValue: '✨',
    color: '#71717A',
  },
];

/**
 * คลังไอคอนสำเร็จรูปสำหรับหน้าสร้างหมวดหมู่ใหม่ (+ Custom Category / + Subcategory)
 */
export const CUSTOM_ICON_GROUPS: CustomIconGroup[] = [
  {
    id: 'food',
    labelTh: 'อาหาร & เครื่องดื่ม',
    labelEn: 'Food & Drinks',
    icons: ['🍽️', '☕', '🧋', '🍜', '🍣', '🍔', '🥐', '🍰', '🥗', '🍷'],
  },
  {
    id: 'lifestyle',
    labelTh: 'ช้อปปิ้ง & ไลฟ์สไตล์',
    labelEn: 'Shopping & Lifestyle',
    icons: ['🛍️', '👗', '👟', '💄', '✨', '💍', '🕶️', '🎁', '💐', '🧴'],
  },
  {
    id: 'home',
    labelTh: 'บ้าน บิล & เทคโนโลยี',
    labelEn: 'Home, Bills & Tech',
    icons: ['🏠', '⚡', '💧', '📱', '💻', '🌐', '🛋️', '🧹', '🔧', '📦'],
  },
  {
    id: 'transport',
    labelTh: 'เดินทาง & ท่องเที่ยว',
    labelEn: 'Transport & Travel',
    icons: ['🚕', '🚗', '⛽', '🚇', '✈️', '🏨', '🗺️', '🧳', '🏖️', '🎫'],
  },
  {
    id: 'health',
    labelTh: 'สุขภาพ & งานอดิเรก',
    labelEn: 'Health & Hobbies',
    icons: ['💊', '🏥', '🏃', '🧘', '🎬', '🎵', '🎮', '📚', '🎨', '🐾'],
  },
  {
    id: 'finance',
    labelTh: 'การเงิน รายรับ & งาน',
    labelEn: 'Finance, Income & Work',
    icons: ['💼', '💰', '💵', '💳', '📈', '🏦', '🏆', '🧧', '🛡️', '🪙'],
  },
];