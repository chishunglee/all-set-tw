import type { TdccSnapshotInitialization } from "./protocol";

/**
 * 集保券商帳戶過濾（自訂功能）。
 *
 * 由 Worker 環境變數 `TDCC_BROKER_FILTER` 設定，以逗號或空白分隔，每項可為：
 * - 券商代號，例如 `1234`：保留該券商底下的所有證券帳戶；
 * - `券商代號:帳號`：只保留指定的證券帳戶。
 *
 * 未設定或為空字串時不過濾，行為與原版相同。
 */
export function parseTdccBrokerFilter(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

export function matchesTdccBroker(
  tokens: readonly string[],
  input: { brokerNo?: string; brokerAccount?: string },
): boolean {
  if (!input.brokerNo) return false;
  return tokens.some((token) =>
    token.includes(":")
      ? token === `${input.brokerNo}:${input.brokerAccount ?? ""}`
      : token === input.brokerNo,
  );
}

/**
 * 依券商帳戶過濾集保快照：
 * - 股票／ETF 持倉與交易紀錄只保留符合的證券帳戶；
 * - 基金沒有券商帳戶資訊，設定過濾時一律排除；
 * - 被排除帳戶的交割現金（`settlement:券商代號:帳號`）一併排除；
 * - 集保提供的資產走勢是所有帳戶的合計，無法拆分，改寫入保留帳戶當日的台股市值；
 * - 集保登錄的銀行帳戶（TSP）不屬於任何證券帳戶，維持原樣。
 */
export function filterTdccInitializationByBroker(
  initialized: TdccSnapshotInitialization,
  tokens: readonly string[],
): TdccSnapshotInitialization {
  if (tokens.length === 0) return initialized;

  const excludedSettlementIds = new Set(
    initialized.snapshot.holdings
      .filter(
        (holding) =>
          holding.brokerNo &&
          holding.brokerAccount &&
          !matchesTdccBroker(tokens, holding),
      )
      .map(
        (holding) => `settlement:${holding.brokerNo}:${holding.brokerAccount}`,
      ),
  );
  const keepAccount = (accountId: string) =>
    !excludedSettlementIds.has(accountId);
  const snapshot = initialized.snapshot;
  const investmentPositions = snapshot.investmentPositions.filter((position) =>
    matchesTdccBroker(tokens, position),
  );

  return {
    ...initialized,
    stockAccounts: initialized.stockAccounts.filter((account) =>
      matchesTdccBroker(tokens, account),
    ),
    snapshot: {
      ...snapshot,
      holdings: snapshot.holdings.filter((holding) =>
        matchesTdccBroker(tokens, holding),
      ),
      investmentPositions,
      bankAccounts: snapshot.bankAccounts.filter((account) =>
        keepAccount(account.sourceId),
      ),
      bankBalanceSnapshots: snapshot.bankBalanceSnapshots.filter((balance) =>
        keepAccount(balance.accountId),
      ),
      netWorthHistory: filteredStockHistory(investmentPositions),
    },
  };
}

/**
 * 集保的資產走勢是所有帳戶合計，過濾時改以保留帳戶的台股市值記錄當日一點，
 * 每次同步累積成走勢。基金已被排除，因此只寫入 `stock`。
 */
function filteredStockHistory(
  positions: TdccSnapshotInitialization["snapshot"]["investmentPositions"],
): TdccSnapshotInitialization["snapshot"]["netWorthHistory"] {
  const valued = positions.filter(
    (position) =>
      position.assetType !== "fund" &&
      position.currency === "TWD" &&
      position.marketValue !== undefined,
  );
  if (valued.length === 0) return [];
  const date = valued
    .map((position) => position.asOfDate.slice(0, 10))
    .sort()
    .at(-1)!;
  const netWorth = valued.reduce(
    (sum, position) => sum + (position.marketValue ?? 0),
    0,
  );
  return [{ date, netWorth, assetType: "stock" }];
}
