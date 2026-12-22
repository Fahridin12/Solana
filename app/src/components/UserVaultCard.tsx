import React, { useState } from "react";
import { UserCardData, VaultData } from "../hooks/useLiquidityVault";
import {
  CreditCard,
  ArrowDownCircle,
  ArrowUpCircle,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

interface UserVaultCardProps {
  userCard: UserCardData | null;
  vault: VaultData | null;
  tokenABalance: number;
  shareBalance: number;
  onOpenCard: () => Promise<string>;
  onDeposit: (amount: number) => Promise<string>;
  onWithdraw: (shares: number) => Promise<string>;
}

export const UserVaultCard: React.FC<UserVaultCardProps> = ({
  userCard,
  vault,
  tokenABalance,
  shareBalance,
  onOpenCard,
  onDeposit,
  onWithdraw,
}) => {
  const [activeTab, setActiveTab] = useState<"deposit" | "withdraw">("deposit");
  const [depositAmount, setDepositAmount] = useState<string>("");
  const [withdrawShares, setWithdrawShares] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [lastTx, setLastTx] = useState<string | null>(null);

  const sharePrice = vault ? vault.sharePrice : 1.0;
  const isLocked = vault ? vault.inClmmPosition : false;

  // Live previews
  const numDeposit = parseFloat(depositAmount) || 0;
  const previewShares = numDeposit / sharePrice;

  const numSharesToWithdraw = parseFloat(withdrawShares) || 0;
  const part = vault && vault.totalShares > 0 ? numSharesToWithdraw / vault.totalShares : 0;
  const outA = part * (vault?.reserveA ?? 0);
  const outB = part * (vault?.reserveB ?? 0);
  const ownership = vault && vault.totalShares > 0 ? (shareBalance / vault.totalShares) * 100 : 0;
  const holdsB = !!vault && !isLocked && vault.reserveB > 0;

  const handleOpenCard = async () => {
    try {
      setSubmitting(true);
      const sig = await onOpenCard();
      setLastTx(sig);
    } catch {
      // the error is already shown in the banner
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (numDeposit <= 0) return;
    try {
      setSubmitting(true);
      const sig = await onDeposit(numDeposit);
      setLastTx(sig);
      setDepositAmount("");
    } catch {
      // the error is already shown in the banner
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (numSharesToWithdraw <= 0) return;
    try {
      setSubmitting(true);
      const sig = await onWithdraw(numSharesToWithdraw);
      setLastTx(sig);
      setWithdrawShares("");
    } catch {
      // the error is already shown in the banner
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#151722] border border-white/10 rounded-2xl p-6 relative overflow-hidden flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center space-x-2">
            <CreditCard className="w-5 h-5 text-[#14F195]" />
            <h3 className="font-bold text-lg text-white">Карточка пользователя (Недели 8–10)</h3>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-md bg-[#14F195]/10 text-[#14F195] border border-[#14F195]/20 font-bold">
            PDA: ["user-card", vault, user]
          </span>
        </div>

        {/* User Card State or Create Prompt */}
        {!userCard ? (
          <div className="bg-[#0c0d14] border border-dashed border-white/20 rounded-xl p-5 text-center mb-6">
            <Sparkles className="w-8 h-8 text-[#9945FF] mx-auto mb-2" />
            <h4 className="font-bold text-sm text-white mb-1">Неделя 8: Карточка ещё не создана</h4>
            <p className="text-xs text-slate-400 mb-4">
              Чтобы внести депозит и получить share-токены, создайте свою личную on-chain карточку. Её адрес детерминированно вычисляется из вашего кошелька.
            </p>
            <button
              onClick={handleOpenCard}
              disabled={submitting}
              className="w-full bg-gradient-to-r from-[#9945FF] to-[#14F195] text-black font-extrabold text-xs py-3 rounded-xl hover:opacity-90 transition-all flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CreditCard className="w-4 h-4" />}
              <span>Открыть карточку пользователя (Week 8)</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 mb-6">
            <div className="bg-white/5 border border-white/5 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-400 block mb-0.5">Ваши Share-токены</span>
              <div className="flex items-baseline space-x-1">
                <span className="text-xl font-black text-white font-mono">{shareBalance.toFixed(2)}</span>
                <span className="text-xs font-bold text-[#9945FF]">долей</span>
              </div>
              <span className="text-[10px] text-emerald-400 mt-1 block">
                ≈ {(shareBalance * sharePrice).toFixed(2)} USDe в котле
              </span>
            </div>

            <div className="bg-white/5 border border-white/5 rounded-xl p-3.5">
              <span className="text-[11px] text-slate-400 block mb-0.5">Доля в общем Vault</span>
              <div className="flex items-baseline space-x-1">
                <span className="text-xl font-black text-[#14F195] font-mono">
                  {ownership.toFixed(2)}%
                </span>
              </div>
              <span className="text-[10px] text-slate-400 mt-1 block">
                Внесено всего: {userCard.depositedAmount.toFixed(2)}
              </span>
            </div>
          </div>
        )}

        {/* Locked warning */}
        {isLocked && (
          <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 mb-5 flex items-start space-x-2 text-xs text-amber-300">
            <ShieldAlert className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <span>
              <strong>Средства работают в CLMM позиции!</strong> Депозиты и выводы временно на паузе до ребалансировки/закрытия позиции администратором.
            </span>
          </div>
        )}

        {holdsB && activeTab === "deposit" && (
          <div className="bg-sky-500/10 border border-sky-500/20 rounded-xl p-3 mb-5 text-xs text-sky-300">
            Сейчас часть vault в USDC. Вывести средства можно, а новые вклады откроются, когда администратор обменяет USDC обратно на USDe.
          </div>
        )}

        {/* Deposit / Withdraw Tabs */}
        <div className="flex rounded-xl bg-black/40 p-1 mb-4 border border-white/10">
          <button
            onClick={() => setActiveTab("deposit")}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
              activeTab === "deposit"
                ? "bg-[#14F195] text-black shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ArrowDownCircle className="w-4 h-4" />
            <span>Неделя 9: Внести (Deposit)</span>
          </button>
          <button
            onClick={() => setActiveTab("withdraw")}
            className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center space-x-1.5 ${
              activeTab === "withdraw"
                ? "bg-[#9945FF] text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span>Неделя 10: Вывести (Withdraw)</span>
          </button>
        </div>

        {/* Tab 1: Deposit Form */}
        {activeTab === "deposit" ? (
          <form onSubmit={handleDeposit} className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Сумма депозита (USDe)</span>
                <span>Баланс: {tokenABalance.toFixed(2)} USDe</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min="0.000001"
                  required
                  disabled={isLocked || !userCard}
                  placeholder="0.00"
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="w-full bg-[#0c0d14] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#14F195]"
                />
                <button
                  type="button"
                  onClick={() => setDepositAmount(tokenABalance.toString())}
                  className="absolute right-2.5 top-2.5 text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-300"
                >
                  MAX
                </button>
              </div>
            </div>

            {numDeposit > 0 && (
              <div className="bg-black/30 border border-white/5 rounded-xl p-2.5 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-400">Получите квитанций:</span>
                  <span className="font-mono font-bold text-[#14F195]">
                    ≈ {previewShares.toFixed(2)} долей
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  Формула: {vault && vault.totalShares > 0 ? "вклад ÷ всё в vault × все share" : "1 токен = 1 share (первый вкладчик)"}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || numDeposit <= 0 || numDeposit > tokenABalance || isLocked || holdsB || !userCard}
              className="w-full bg-gradient-to-r from-[#14F195] to-[#00C278] text-black font-extrabold text-sm py-3.5 rounded-xl hover:opacity-95 transition-all flex items-center justify-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[#14F195]/20"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowDownCircle className="w-4 h-4" />
              )}
              <span>Внести токены в Vault (Неделя 9)</span>
            </button>
          </form>
        ) : (
          /* Tab 2: Withdraw Form */
          <form onSubmit={handleWithdraw} className="space-y-3">
            <div>
              <div className="flex justify-between text-xs text-slate-400 mb-1">
                <span>Сколько share-токенов вернуть</span>
                <span>Доступно: {shareBalance.toFixed(2)} долей</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  min="0.000001"
                  max={shareBalance}
                  required
                  disabled={isLocked || !userCard || shareBalance <= 0}
                  placeholder="0.00"
                  value={withdrawShares}
                  onChange={(e) => setWithdrawShares(e.target.value)}
                  className="w-full bg-[#0c0d14] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#9945FF]"
                />
                <button
                  type="button"
                  onClick={() => setWithdrawShares(shareBalance.toString())}
                  className="absolute right-2.5 top-2.5 text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-300"
                >
                  MAX
                </button>
              </div>
            </div>

            {numSharesToWithdraw > 0 && (
              <div className="bg-black/30 border border-white/5 rounded-xl p-2.5 text-xs text-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-400">Заберёте из хранилища:</span>
                  <span className="font-mono font-bold text-[#14F195]">
                    {outA.toFixed(2)} USDe{outB > 0 ? ` + ${outB.toFixed(2)} USDC` : ""}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  Механика: сжигание share-токенов через CPI + перевод токенов хранилища
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || numSharesToWithdraw <= 0 || isLocked || !userCard || numSharesToWithdraw > shareBalance}
              className="w-full bg-gradient-to-r from-[#9945FF] to-[#7928CA] text-white font-extrabold text-sm py-3.5 rounded-xl hover:opacity-90 transition-all flex items-center justify-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-[#9945FF]/20"
            >
              {submitting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowUpCircle className="w-4 h-4" />
              )}
              <span>Сжечь доли и забрать токены (Неделя 10)</span>
            </button>
          </form>
        )}
      </div>

      {lastTx && (
        <div className="mt-4 p-3 bg-black/40 border border-white/10 rounded-xl flex items-center justify-between text-xs">
          <span className="flex items-center space-x-1.5 text-emerald-400">
            <CheckCircle2 className="w-4 h-4" />
            <span>Успешно:</span>
          </span>
          <a
            href={`https://explorer.solana.com/tx/${lastTx}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
            className="text-[#14F195] hover:underline flex items-center space-x-1 font-mono text-[11px]"
          >
            <span>{lastTx.slice(0, 8)}...{lastTx.slice(-8)}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}
    </div>
  );
};
