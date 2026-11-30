import React, { useState } from "react";
import { VaultData } from "../hooks/useLiquidityVault";
import {
  SlidersHorizontal,
  ArrowRightLeft,
  Briefcase,
  Coins,
  Unlock,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
} from "lucide-react";

interface RaydiumClmmSectionProps {
  vault: VaultData | null;
  config: any;
}

export const RaydiumClmmSection: React.FC<RaydiumClmmSectionProps> = ({ vault, config }) => {
  const [slippage, setSlippage] = useState("1.0");
  const [swapAmount, setSwapAmount] = useState("100");
  const [feeAmount, setFeeAmount] = useState("50");
  const [submitting, setSubmitting] = useState(false);
  const [lastTx, setLastTx] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const inPosition = vault ? vault.inClmmPosition : false;

  const handleSimulateSwap = () => {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setLastTx("5Qx9Z...raydiumSwapTx");
      setActionNotice(`Неделя 12: Swap ${swapAmount} USDe -> USDC через Raydium CLMM выполнен с проскальзыванием <${slippage}%!`);
    }, 1000);
  };

  const handleSimulateOpenPosition = () => {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setLastTx("3Ty8M...openPositionTx");
      setActionNotice("Неделя 13: Позиция в диапазоне [-100, +100] успешно открыта! Vault стал LP провайдером.");
    }, 1000);
  };

  const handleSimulateCollectFees = () => {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setLastTx("4Zw7K...collectFeesTx");
      setActionNotice(`Неделя 13: Собрано ${feeAmount} USDe комиссий! Доля каждого вкладчика выросла.`);
    }, 1000);
  };

  const handleSimulateClosePosition = () => {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setLastTx("7Lk2P...closePositionTx");
      setActionNotice("Неделя 13: Позиция закрыта. Ликвидность вернулась в vault. Пользователи могут выводить средства.");
    }, 1000);
  };

  return (
    <div className="bg-[#151722] border border-white/10 rounded-2xl p-6 relative overflow-hidden">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <SlidersHorizontal className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-lg text-white">Raydium CLMM & Управление (Недели 11–13)</h3>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
          Панель Администратора
        </span>
      </div>

      <p className="text-xs text-slate-400 mb-5">
        Администратор управляет средствами хранилища: ребалансирует токены обменом через Raydium CLMM пул, размещает средства в ценовом коридоре и собирает накопленные торговые комиссии.
      </p>

      {/* CLMM Parameters Cards (Week 11) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6 text-xs font-mono">
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px] font-sans">Пул ликвидности (Week 11)</span>
          <span className="font-bold text-white text-sm">USDe / USDC</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">Raydium Devnet CLMM</span>
        </div>
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px] font-sans">Ценовой диапазон (Ticks)</span>
          <span className="font-bold text-[#14F195] text-sm">[-100, +100]</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">±1.00% вокруг паритета</span>
        </div>
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px] font-sans">Защита от проскальзывания</span>
          <span className="font-bold text-[#9945FF] text-sm">Slippage &lt; {slippage}%</span>
          <span className="text-[10px] text-slate-500 block mt-0.5">min_amount_out guard</span>
        </div>
      </div>

      {/* Action Controls Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Action 1: Raydium Swap (Week 12) */}
        <div className="bg-white/5 border border-white/5 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center space-x-2 text-xs font-bold text-white mb-2">
              <ArrowRightLeft className="w-4 h-4 text-sky-400" />
              <span>Неделя 12: Swap через Raydium</span>
            </div>
            <p className="text-[11px] text-slate-400 mb-3">
              Обмен токенов хранилища для приведения к нужной пропорции перед открытием позиции в пуле.
            </p>
            <div className="flex space-x-2 mb-3">
              <input
                type="number"
                value={swapAmount}
                onChange={(e) => setSwapAmount(e.target.value)}
                placeholder="Сумма"
                className="w-1/2 bg-[#0c0d14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="number"
                step="0.1"
                value={slippage}
                onChange={(e) => setSlippage(e.target.value)}
                placeholder="Slippage %"
                className="w-1/2 bg-[#0c0d14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </div>
          <button
            onClick={handleSimulateSwap}
            disabled={submitting}
            className="w-full bg-sky-500 hover:bg-sky-400 text-black font-bold text-xs py-2 rounded-lg transition-all"
          >
            {submitting ? "Выполняется..." : "Выполнить Swap"}
          </button>
        </div>

        {/* Action 2: Open / Close CLMM Position (Week 13) */}
        <div className="bg-white/5 border border-white/5 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <div className="flex items-center space-x-2 text-xs font-bold text-white mb-2">
              <Briefcase className="w-4 h-4 text-amber-400" />
              <span>Неделя 13: Позиция в CLMM</span>
            </div>
            <p className="text-[11px] text-slate-400 mb-3">
              Размещение средств хранилища в выбранном ценовом коридоре пула или их возврат обратно.
            </p>
          </div>
          <div className="flex space-x-2">
            {!inPosition ? (
              <button
                onClick={handleSimulateOpenPosition}
                disabled={submitting}
                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs py-2 rounded-lg transition-all"
              >
                Открыть позицию (LP)
              </button>
            ) : (
              <button
                onClick={handleSimulateClosePosition}
                disabled={submitting}
                className="w-full bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs py-2 rounded-lg transition-all"
              >
                Закрыть позицию
              </button>
            )}
          </div>
        </div>

        {/* Action 3: Collect Fees (Week 13) */}
        <div className="sm:col-span-2 bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
              <Coins className="w-4 h-4" />
              <span>Неделя 13: Собрать комиссии (Collect Fees)</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Комиссии поступают в общий котёл, увеличивая стоимость каждого share-токена для всех вкладчиков.
            </p>
          </div>
          <button
            onClick={handleSimulateCollectFees}
            disabled={submitting}
            className="w-full sm:w-auto px-5 py-2.5 bg-emerald-400 hover:bg-emerald-300 text-black font-extrabold text-xs rounded-xl transition-all shadow-lg shadow-emerald-400/20"
          >
            Собрать комиссии в Vault
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="mt-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between">
          <span>{actionNotice}</span>
          {lastTx && (
            <a
              href={`https://explorer.solana.com/tx/${lastTx}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className="text-[#14F195] underline flex items-center space-x-1"
            >
              <span>Explorer</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};
