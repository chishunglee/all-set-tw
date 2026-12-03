import { describe, expect, it } from "vitest";
import type { ClassificationRuleMatchRow } from "../../../src/features/classification/repository";
import { invoiceExcludedByRules } from "../../../src/features/classification/service";

function rule(
  overrides: Partial<ClassificationRuleMatchRow>,
): ClassificationRuleMatchRow {
  return {
    id: "user:rule",
    category_id: "transport",
    label: "交通",
    target_type: "bank_transaction",
    field: "any_text",
    operator: "contains",
    pattern: "台亞石油",
    is_system: 0,
    excluded_from_calculation: 1,
    ...overrides,
  } as ClassificationRuleMatchRow;
}

describe("發票依「不計入收支」自訂規則排除", () => {
  const seller = "台亞石油股份有限公司林口忠孝加油站";

  it("賣方名稱符合排除規則時排除", () => {
    expect(invoiceExcludedByRules(seller, [rule({})])).toBe(true);
  });

  it("規則未設定不計入收支時不排除", () => {
    expect(
      invoiceExcludedByRules(seller, [rule({ excluded_from_calculation: 0 })]),
    ).toBe(false);
  });

  it("系統規則不套用到發票", () => {
    expect(invoiceExcludedByRules(seller, [rule({ is_system: 1 })])).toBe(
      false,
    );
  });

  it("取優先順序最高的符合規則", () => {
    const keep = rule({
      id: "user:keep",
      pattern: "台亞",
      excluded_from_calculation: 0,
    });
    expect(invoiceExcludedByRules(seller, [keep, rule({})])).toBe(false);
  });

  it("沒有賣方名稱或不符合時不排除", () => {
    expect(invoiceExcludedByRules(undefined, [rule({})])).toBe(false);
    expect(invoiceExcludedByRules("全聯實業", [rule({})])).toBe(false);
  });
});
