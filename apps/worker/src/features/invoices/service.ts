import {
  findInvoice,
  listInvoiceItems,
  listInvoices,
  listInvoicesByIds,
  listInvoicesInRange,
  updateInvoiceCalculationExclusion,
  type InvoicePageCursor,
  type InvoiceRow,
} from "./repository";
import type { MonthDateRange } from "../../platform/month-range";
import { listEnabledClassificationRules } from "../classification/repository";
import { invoiceExcludedByRules } from "../classification/service";

export class InvoiceNotFoundError extends Error {}

export async function getInvoicePage(
  db: D1Database,
  limit: number,
  cursor?: InvoicePageCursor,
) {
  const rows = await listInvoices(db, limit + 1, cursor);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  return {
    hasMore,
    last: page.at(-1),
    invoices: (await withRuleExclusion(db, page)).map(presentInvoiceSummary),
  };
}

export async function getInvoicesRange(
  db: D1Database,
  range: MonthDateRange,
  days?: string[],
) {
  const rows = await listInvoicesInRange(db, range, days);
  return (await withRuleExclusion(db, rows)).map(presentInvoiceSummary);
}

export async function getInvoicesByIds(db: D1Database, ids: string[]) {
  if (ids.length === 0) return [];
  const rows = await listInvoicesByIds(db, ids);
  return (await withRuleExclusion(db, rows)).map(presentInvoiceSummary);
}

export async function getInvoiceDetail(db: D1Database, invoiceId: string) {
  const invoice = await findInvoice(db, invoiceId);
  if (!invoice) throw new InvoiceNotFoundError();
  const [withRule, items] = await Promise.all([
    withRuleExclusion(db, [invoice]),
    listInvoiceItems(db, [invoiceId]),
  ]);
  return presentInvoice(
    withRule[0] ?? invoice,
    items.map(({ invoiceId: _invoiceId, ...item }) => item),
  );
}

export async function setInvoiceCalculationPreference(
  db: D1Database,
  invoiceId: string,
  excludedFromCalculation: boolean,
) {
  if (
    !(await updateInvoiceCalculationExclusion(
      db,
      invoiceId,
      excludedFromCalculation,
    ))
  )
    throw new InvoiceNotFoundError();
}

/** 手動勾選優先；未勾選時，符合「不計入收支」自訂規則的發票也排除統計。 */
async function withRuleExclusion<
  T extends { sellerName: string | null; excludedFromCalculation: boolean },
>(db: D1Database, rows: T[]): Promise<T[]> {
  if (rows.every((row) => row.excludedFromCalculation || !row.sellerName))
    return rows;
  const rules = await listEnabledClassificationRules(db);
  return rows.map((row) =>
    !row.excludedFromCalculation &&
    invoiceExcludedByRules(row.sellerName, rules)
      ? { ...row, excludedFromCalculation: true }
      : row,
  );
}

function presentInvoice<T extends Omit<InvoiceRow, "updatedAt"> | InvoiceRow>(
  invoice: T,
  items: unknown[],
) {
  return {
    ...presentInvoiceSummary(invoice),
    items,
  };
}

function presentInvoiceSummary<
  T extends Omit<InvoiceRow, "updatedAt"> | InvoiceRow,
>(invoice: T) {
  const { updatedAt: _updatedAt, ...presented } = invoice as InvoiceRow;
  return {
    ...presented,
    invoiceNumber: invoice.invoiceNumber ?? undefined,
    sellerName: invoice.sellerName ?? undefined,
  };
}
