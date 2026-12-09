import {
	BehaviorTag,
	FinanceAccount,
	FinanceCategory,
	FinanceTransaction,
	TransactionType,
} from '../types/finance';

export interface TransactionFilterOptions {
	profileId: string;
	query?: string;
	type?: 'all' | TransactionType;
	accountId?: string; // matches either accountId or toAccountId
	categoryId?: string;
	tagId?: string;
	yearMonth?: string; // optional YYYY-MM; empty/undefined = all time
}

export function filterTransactions(
	transactions: FinanceTransaction[],
	options: TransactionFilterOptions,
	accounts: FinanceAccount[] = [],
	categories: FinanceCategory[] = [],
	tags: BehaviorTag[] = []
): FinanceTransaction[] {
	const q = (options.query ?? '').trim().toLowerCase();
	const typeFilter = options.type ?? 'all';

	const accountMap = new Map(accounts.map((a) => [a.id, a]));
	const categoryMap = new Map(categories.map((c) => [c.id, c]));
	const tagMap = new Map(tags.map((t) => [t.id, t]));

	return transactions
		.filter((tx) => {
			if (tx.profileId !== options.profileId) return false;

			if (typeFilter !== 'all' && tx.type !== typeFilter) return false;

			if (options.yearMonth && !tx.date.startsWith(options.yearMonth)) {
				return false;
			}

			if (options.accountId && options.accountId !== 'all') {
				const matchFrom = tx.accountId === options.accountId;
				const matchTo = tx.toAccountId === options.accountId;
				if (!matchFrom && !matchTo) return false;
			}

			if (options.categoryId && options.categoryId !== 'all') {
				if (tx.categoryId !== options.categoryId) return false;
			}

			if (options.tagId && options.tagId !== 'all') {
				if (!tx.tagIds.includes(options.tagId)) return false;
			}

			if (q.length > 0) {
				const noteMatch = (tx.note ?? '').toLowerCase().includes(q);
				const dateMatch = tx.date.toLowerCase().includes(q);
				const amountMatch = String(tx.amount).includes(q) || String(tx.baseAmount).includes(q);
				const catName = (categoryMap.get(tx.categoryId)?.name ?? '').toLowerCase();
				const catEn = (categoryMap.get(tx.categoryId)?.nameEn ?? '').toLowerCase();
				const accName = (accountMap.get(tx.accountId)?.name ?? '').toLowerCase();
				const tagNames = tx.tagIds
					.map((id) => (tagMap.get(id)?.name ?? '').toLowerCase())
					.join(' ');

				const hit =
					noteMatch ||
					dateMatch ||
					amountMatch ||
					catName.includes(q) ||
					catEn.includes(q) ||
					accName.includes(q) ||
					tagNames.includes(q);

				if (!hit) return false;
			}

			return true;
		})
		.sort((a, b) => {
			if (a.date !== b.date) return b.date.localeCompare(a.date);
			return b.id.localeCompare(a.id);
		});
}