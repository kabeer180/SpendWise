import type { Category, CategoryKind, PaymentMethod } from './types';

export const DEFAULT_CATEGORIES: readonly Category[] = [
  // Expense categories
  { id: 'food-delivery', name: 'Food delivery', kind: 'expense', color: '#f97316', discretionary: true, builtIn: true },
  { id: 'eating-out', name: 'Eating out', kind: 'expense', color: '#fb923c', discretionary: true, builtIn: true },
  { id: 'groceries', name: 'Groceries', kind: 'expense', color: '#22c55e', discretionary: false, builtIn: true },
  { id: 'transport', name: 'Transport', kind: 'expense', color: '#3b82f6', discretionary: false, builtIn: true },
  { id: 'shopping', name: 'Shopping', kind: 'expense', color: '#ec4899', discretionary: true, builtIn: true },
  { id: 'entertainment', name: 'Entertainment', kind: 'expense', color: '#a855f7', discretionary: true, builtIn: true },
  { id: 'subscriptions', name: 'Subscriptions', kind: 'expense', color: '#8b5cf6', discretionary: true, builtIn: true },
  { id: 'education', name: 'Education', kind: 'expense', color: '#0ea5e9', discretionary: false, builtIn: true },
  { id: 'bills', name: 'Bills & utilities', kind: 'expense', color: '#eab308', discretionary: false, builtIn: true },
  { id: 'mobile-internet', name: 'Mobile & internet', kind: 'expense', color: '#06b6d4', discretionary: false, builtIn: true },
  { id: 'rent', name: 'Rent & housing', kind: 'expense', color: '#64748b', discretionary: false, builtIn: true },
  { id: 'health', name: 'Health', kind: 'expense', color: '#ef4444', discretionary: false, builtIn: true },
  { id: 'personal-care', name: 'Personal care', kind: 'expense', color: '#f472b6', discretionary: true, builtIn: true },
  { id: 'travel', name: 'Travel', kind: 'expense', color: '#14b8a6', discretionary: true, builtIn: true },
  { id: 'gifts', name: 'Gifts & donations', kind: 'expense', color: '#d946ef', discretionary: true, builtIn: true },
  { id: 'fuel', name: 'Fuel & charging', kind: 'expense', color: '#2563eb', discretionary: false, builtIn: true },
  { id: 'other-expense', name: 'Other', kind: 'expense', color: '#94a3b8', discretionary: false, builtIn: true },
  // Income categories
  { id: 'allowance', name: 'Allowance', kind: 'income', color: '#10b981', discretionary: false, builtIn: true },
  { id: 'pocket-money', name: 'Pocket money', kind: 'income', color: '#34d399', discretionary: false, builtIn: true },
  { id: 'salary', name: 'Salary / stipend', kind: 'income', color: '#059669', discretionary: false, builtIn: true },
  { id: 'freelance', name: 'Freelance & side work', kind: 'income', color: '#16a34a', discretionary: false, builtIn: true },
  { id: 'gift-received', name: 'Gifts received', kind: 'income', color: '#4ade80', discretionary: false, builtIn: true },
  { id: 'interest', name: 'Interest & returns', kind: 'income', color: '#15803d', discretionary: false, builtIn: true },
  { id: 'other-income', name: 'Other income', kind: 'income', color: '#86efac', discretionary: false, builtIn: true },
];

export const UNKNOWN_CATEGORY: Category = {
  id: '__unknown__',
  name: 'Uncategorised',
  kind: 'expense',
  color: '#94a3b8',
  discretionary: false,
  builtIn: true,
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  upi: 'UPI',
  cash: 'Cash',
  debit_card: 'Debit card',
  credit_card: 'Credit card',
  bank_transfer: 'Bank transfer',
};

/** Words people commonly use for a category, used by CSV import and the assistant. */
export const CATEGORY_ALIASES: Record<string, string[]> = {
  'food-delivery': ['food delivery', 'swiggy', 'zomato', 'delivery', 'takeaway', 'order food'],
  'eating-out': ['eating out', 'restaurant', 'restaurants', 'dining', 'cafe', 'canteen', 'dine out'],
  groceries: ['grocery', 'groceries', 'blinkit', 'zepto', 'instamart', 'bigbasket', 'kirana', 'vegetables'],
  transport: ['transport', 'travel local', 'uber', 'ola', 'rapido', 'metro', 'bus', 'auto', 'cab', 'commute'],
  shopping: ['shopping', 'amazon', 'flipkart', 'myntra', 'ajio', 'clothes', 'meesho'],
  entertainment: ['entertainment', 'movies', 'movie', 'games', 'gaming', 'bookmyshow', 'concert'],
  subscriptions: ['subscription', 'subscriptions', 'netflix', 'spotify', 'prime', 'hotstar', 'youtube premium'],
  education: ['education', 'books', 'course', 'courses', 'college', 'fees', 'tuition', 'stationery'],
  bills: ['bills', 'bill', 'electricity', 'water', 'gas', 'utilities'],
  'mobile-internet': ['mobile', 'recharge', 'internet', 'wifi', 'broadband', 'data pack', 'phone bill'],
  rent: ['rent', 'housing', 'pg', 'hostel'],
  health: ['health', 'medicine', 'medicines', 'doctor', 'pharmacy', 'gym', 'hospital'],
  'personal-care': ['personal care', 'salon', 'haircut', 'grooming', 'cosmetics'],
  travel: ['travel', 'trip', 'flight', 'train', 'hotel', 'vacation', 'irctc'],
  gifts: ['gift', 'gifts', 'donation', 'donations', 'charity'],
  fuel: ['fuel', 'petrol', 'diesel', 'charging', 'ev charging', 'cng'],
  'other-expense': ['other', 'misc', 'miscellaneous'],
  allowance: ['allowance'],
  'pocket-money': ['pocket money'],
  salary: ['salary', 'stipend', 'internship'],
  freelance: ['freelance', 'side work', 'side hustle'],
  'gift-received': ['gift received', 'gifts received'],
  interest: ['interest', 'returns', 'dividend'],
  'other-income': ['other income'],
};

/** Broader groups the assistant understands, e.g. "food" covers delivery, eating out and groceries. */
export const CATEGORY_GROUPS: Record<string, { label: string; ids: string[] }> = {
  food: { label: 'food (delivery, eating out and groceries)', ids: ['food-delivery', 'eating-out', 'groceries'] },
  'eating out and delivery': { label: 'food delivery and eating out', ids: ['food-delivery', 'eating-out'] },
};

export function allCategories(custom: readonly Category[]): Category[] {
  return [...DEFAULT_CATEGORIES, ...custom];
}

export function categoriesOfKind(custom: readonly Category[], kind: CategoryKind): Category[] {
  return allCategories(custom).filter((c) => c.kind === kind);
}

export function buildCategoryMap(custom: readonly Category[]): Map<string, Category> {
  return new Map(allCategories(custom).map((c) => [c.id, c]));
}

export function findCategory(map: Map<string, Category>, id: string): Category {
  return map.get(id) ?? UNKNOWN_CATEGORY;
}

/** Best-effort match of free text (a CSV value) to a category id of the given kind. */
export function matchCategory(text: string, custom: readonly Category[], kind: CategoryKind): string | null {
  const needle = text.trim().toLowerCase();
  if (!needle) return null;
  const candidates = categoriesOfKind(custom, kind);
  const exact = candidates.find((c) => c.id === needle || c.name.toLowerCase() === needle);
  if (exact) return exact.id;
  for (const c of candidates) {
    const aliases = CATEGORY_ALIASES[c.id] ?? [];
    if (aliases.some((a) => a === needle)) return c.id;
  }
  return null;
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
