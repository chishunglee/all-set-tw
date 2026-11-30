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
 * - 集保提供的資產走勢是所有帳戶的合計，無法拆分，設定過濾時不寫入；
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
      investmentPositions: snapshot.investmentPositions.filter((position) =>
        matchesTdccBroker(tokens, position),
      ),
      bankAccounts: snapshot.bankAccounts.filter((account) =>
        keepAccount(account.sourceId),
      ),
      bankBalanceSnapshots: snapshot.bankBalanceSnapshots.filter((balance) =>
        keepAccount(balance.accountId),
      ),
      netWorthHistory: [],
    },
  };
}
