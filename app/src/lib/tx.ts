import { AnchorProvider } from "@anchor-lang/core";
import { Signer, Transaction, TransactionInstruction } from "@solana/web3.js";

/** Send instructions through the connected wallet and wait for confirmation. */
export function sendTx(provider: AnchorProvider, instructions: TransactionInstruction[], signers: Signer[] = []) {
  return provider.sendAndConfirm(new Transaction().add(...instructions), signers, { commitment: "confirmed" });
}

const HINTS: [string, string][] = [
  ["User rejected", "Транзакция отклонена в кошельке."],
  ["VaultLockedInPosition", "Средства в позиции CLMM: сначала закройте её."],
  ["VaultHoldsTokenB", "В vault есть USDC: обменяйте его обратно на USDe, потом вносите."],
  ["Unauthorized", "Это действие доступно только администратору vault."],
  ["TooLittleOutputReceived", "Цена изменилась сильнее допустимого: сработала защита от проскальзывания."],
  ["PriceSlippageCheck", "Цена изменилась сильнее допустимого: сработала защита от проскальзывания."],
  ["InsufficientShares", "Недостаточно share-токенов."],
  ["insufficient lamports", "Не хватает SOL. Пополните кошелёк на faucet.solana.com."],
  ["no record of a prior credit", "На кошельке нет SOL. Пополните его на faucet.solana.com."],
  ["insufficient funds", "Не хватает тестовых токенов на кошельке."],
  ["429", "Публичный узел devnet перегружен. Подождите несколько секунд и повторите."],
];

export function errorText(e: any): string {
  const text = [e?.message, e, ...(e?.logs ?? e?.transactionLogs ?? [])].join("\n");
  return HINTS.find(([key]) => text.includes(key))?.[1] ?? (e?.message || String(e));
}
