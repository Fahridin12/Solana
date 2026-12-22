import React from "react";
import { VaultData } from "../hooks/useLiquidityVault";
import { Landmark, TrendingUp, Layers, Activity, ExternalLink, ShieldCheck } from "lucide-react";

interface VaultOverviewCardProps {
  vault: VaultData | null;
}

export const VaultOverviewCard: React.FC<VaultOverviewCardProps> = ({ vault }) => {
  const sharePrice = vault ? vault.sharePrice : 1.0;
  const tvl = vault ? vault.totalValue : 0;
  const totalShares = vault ? vault.totalShares : 0;
  const inPosition = vault ? vault.inClmmPosition : false;

  return (
    <div className="bg-[#151722] border border-white/10 rounded-2xl p-6 relative overflow-hidden shadow-xl">
      <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-[#9945FF]/15 to-[#14F195]/15 rounded-full blur-3xl pointer-events-none"></div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-white/10 gap-4">
        <div className="flex items-center space-x-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#9945FF] to-[#14F195] flex items-center justify-center font-black text-black text-xl shadow-lg shadow-[#9945FF]/20">
            <Landmark className="w-6 h-6 text-black" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="font-extrabold text-xl text-white">Liquidity Vault (Недели 8–15)</h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  inPosition
                    ? "bg-[#14F195]/10 text-[#14F195] border-[#14F195]/30 animate-pulse"
                    : "bg-blue-500/10 text-blue-400 border-blue-500/30"
                }`}
              >
                {inPosition ? "● CLMM Позиция активна" : "Депозиты открыты"}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Сквозной DeFi протокол: общий котёл токенов, share-квитанции и Raydium CLMM
            </p>
          </div>
        </div>

        <a
          href={`https://explorer.solana.com/address/${vault?.address}?cluster=devnet`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-[#14F195] transition-all self-start sm:self-auto"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Explorer Vault PDA</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Grid of Core Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
        {/* Metric 1: Total Value Locked */}
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Общий баланс (TVL)</span>
            <Layers className="w-4 h-4 text-[#14F195]" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-black text-white font-mono">{tvl.toFixed(2)}</span>
            <span className="text-xs font-bold text-[#14F195]">USDe</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">
            {vault ? `${(vault.reserveA + vault.positionA).toFixed(2)} USDe + ${(vault.reserveB + vault.positionB).toFixed(2)} USDC` : "Всего токенов в общем «котле»"}
          </span>
        </div>

        {/* Metric 2: Total Share-Tokens */}
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Выпущено Share-токенов</span>
            <Activity className="w-4 h-4 text-[#9945FF]" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-black text-white font-mono">{totalShares.toFixed(2)}</span>
            <span className="text-xs font-bold text-[#9945FF]">долей</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">Квитанции долей пользователей</span>
        </div>

        {/* Metric 3: Current Share Price */}
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Стоимость 1 Share</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-black text-emerald-400 font-mono">
              {sharePrice.toFixed(4)}
            </span>
            <span className="text-xs font-bold text-slate-300">USDe</span>
          </div>
          <span className="text-[10px] text-emerald-400/80 mt-1 block">
            {`${sharePrice >= 1 ? "+" : ""}${((sharePrice - 1) * 100).toFixed(2)}% к начальной цене 1:1`}
          </span>
        </div>

        {/* Metric 4: Accrued Fees */}
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Заработано комиссий</span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <div className="flex items-baseline space-x-1.5">
            <span className="text-2xl font-black text-amber-400 font-mono">{(vault?.feesA ?? 0).toFixed(2)}</span>
            <span className="text-xs font-bold text-slate-400">USDe</span>
          </div>
          <span className="text-[10px] text-slate-500 mt-1 block">и {(vault?.feesB ?? 0).toFixed(2)} USDC</span>
        </div>
      </div>
    </div>
  );
};
