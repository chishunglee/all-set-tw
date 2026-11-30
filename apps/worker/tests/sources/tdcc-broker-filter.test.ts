import { describe, expect, it } from "vitest";
import {
  filterTdccInitializationByBroker,
  matchesTdccBroker,
  parseTdccBrokerFilter,
} from "../../src/sources/tdcc/broker-filter";
import {
  normalizeTdccSnapshot,
  parseTdccStockAccounts,
  type TdccSnapshotInitialization,
} from "../../src/sources/tdcc/protocol";

function stockItem(symbol: string, quantity: string, price: string) {
  const item: string[] = Array.from({ length: 22 }, () => "");
  item[0] = symbol;
  item[1] = symbol;
  item[7] = quantity;
  item[17] = price;
  item[19] = "TWD";
  item[21] = "20261130";
  return item;
}

function initialization(): TdccSnapshotInitialization {
  const stockPayload = {
    accounts: [
      {
        brokerNo: "AAAA",
        brokerAccount: "111",
        cashBalance: "500",
        items: [stockItem("0050", "1000", "100")],
      },
      {
        brokerNo: "BBBB",
        brokerAccount: "222",
        cashBalance: "700",
        items: [stockItem("2330", "10", "1000")],
      },
    ],
  };
  const fundPayload = {
    updateTime: "20261130",
    fundDetails: [{ fundNo: "F1", fundName: "Fund" }],
  };
  const bankBalancesPayload = { tspAccountInfos: [] };
  const trendPayload = {
    chartDate: ["20261130"],
    chartVal: [999],
    fundChartDate: ["20261130"],
    fundChartVal: [1],
  };
  const snapshot = normalizeTdccSnapshot({
    stockPayload,
    fundPayload,
    bankBalancesPayload,
    trendPayload,
    bankEntries: [],
  } as unknown as Parameters<typeof normalizeTdccSnapshot>[0]);
  return {
    stockPayload,
    fundPayload,
    bankBalancesPayload,
    trendPayload,
    stockAccounts: parseTdccStockAccounts(stockPayload),
    bankEntries: [],
    snapshot,
  } as unknown as TdccSnapshotInitialization;
}

describe("集保券商帳戶過濾", () => {
  it("解析逗號與空白分隔的設定", () => {
    expect(parseTdccBrokerFilter(undefined)).toEqual([]);
    expect(parseTdccBrokerFilter(" AAAA, BBBB:222 ")).toEqual([
      "AAAA",
      "BBBB:222",
    ]);
  });

  it("券商代號與帳號比對", () => {
    expect(matchesTdccBroker(["AAAA"], { brokerNo: "AAAA" })).toBe(true);
    expect(
      matchesTdccBroker(["AAAA:111"], { brokerNo: "AAAA", brokerAccount: "2" }),
    ).toBe(false);
    expect(matchesTdccBroker(["AAAA"], {})).toBe(false);
  });

  it("未設定時不改變快照", () => {
    const input = initialization();
    expect(filterTdccInitializationByBroker(input, [])).toBe(input);
  });

  it("只保留指定券商的持倉、交割現金與交易帳戶", () => {
    const input = initialization();
    expect(input.snapshot.investmentPositions).toHaveLength(3);

    const result = filterTdccInitializationByBroker(input, ["AAAA"]);

    expect(
      result.snapshot.investmentPositions.map((position) => position.symbol),
    ).toEqual(["0050"]);
    expect(result.stockAccounts).toEqual([
      expect.objectContaining({ brokerNo: "AAAA", brokerAccount: "111" }),
    ]);
    expect(
      result.snapshot.bankAccounts.map((account) => account.sourceId),
    ).toEqual(["settlement:AAAA:111"]);
    expect(
      result.snapshot.bankBalanceSnapshots.map((balance) => balance.accountId),
    ).toEqual(["settlement:AAAA:111"]);
    expect(result.snapshot.netWorthHistory).toEqual([
      { date: "2026-11-30", netWorth: 100000, assetType: "stock" },
    ]);
  });
});
