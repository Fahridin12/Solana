import { AnchorProvider } from "@anchor-lang/core";
import { Signer, Transaction, TransactionInstruction } from "@solana/web3.js";

/** Send instructions through the connected wallet and wait for confirmation. */
export function sendTx(provider: AnchorProvider, instructions: TransactionInstruction[], signers: Signer[] = []) {
  return provider.sendAndConfirm(new Transaction().add(...instructions), signers, { commitment: "confirmed" });
}

const HINTS: [string, string][] = [
  ["User rejected", "Транзакция отклонена в кошельке."],
  ["VaultLockedInPosition", "Средства в позиции Raydium: сначала закройте её."],
  ["VaultHoldsTokenB", "В хранилище есть USDC: обменяйте его обратно на USDe, потом вносите."],
  ["Unauthorized", "Это действие доступно только администратору хранилища."],
  ["WrongStage", "Заказ уже на другом этапе. Обновите страницу."],
  ["SameParty", "Продавец, покупатель и посредник должны быть разными кошельками."],
  ["WrongSigner", "Это действие доступно другому участнику заказа."],
  ["WrongRecipient", "Адрес получателя не совпадает с участником заказа."],
  ["DeadlineNotReached", "Срок ещё не истёк. Подождите несколько секунд и повторите."],
  ["DeadlinePassed", "Срок отправки уже прошёл."],
  ["BadTimeLimit", "Срок должен быть от 10 секунд до 60 дней."],
  ["BadText", "Текст пустой или слишком длинный."],
  ["ZeroPrice", "Цена должна быть больше нуля."],
  ["AccountNotInitialized", "На кошельке нет нужных токенов."],
  ["Non-base58", "Неверный адрес кошелька."],
  ["Invalid public key", "Неверный адрес кошелька."],
  ["TooLittleOutputReceived", "Цена изменилась сильнее допустимого: сработала защита от проскальзывания."],
  ["PriceSlippageCheck", "Цена изменилась сильнее допустимого: сработала защита от проскальзывания."],
  ["InsufficientShares", "Недостаточно долей."],
  ["insufficient lamports", "Не хватает SOL. Пополните кошелёк на faucet.solana.com."],
  ["no record of a prior credit", "На кошельке нет SOL. Пополните его на faucet.solana.com."],
  ["insufficient funds", "Не хватает тестовых токенов на кошельке."],
  ["429", "Публичный узел devnet перегружен. Подождите несколько секунд и повторите."],
];

export function errorText(e: any): string {
  const text = [e?.message, e, ...(e?.logs ?? e?.transactionLogs ?? [])].join("\n");
  const known = HINTS.find(([key]) => text.includes(key))?.[1];
  if (known) return known;
  const message = e?.message || String(e);
  return /[а-яё]/i.test(message) ? message : `Не получилось выполнить действие. Подробности для разработчика: ${message}`;
}
