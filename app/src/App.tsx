import React, { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Navbar } from "./components/Navbar";
import { VaultOverviewCard } from "./components/VaultOverviewCard";
import { UserVaultCard } from "./components/UserVaultCard";
import { RaydiumClmmSection } from "./components/RaydiumClmmSection";
import { ProfileCard } from "./components/ProfileCard";
import { CounterSection } from "./components/CounterSection";
import { TokenSection } from "./components/TokenSection";
import { SafeDealSection } from "./components/SafeDealSection";
import { PdaExplorer } from "./components/PdaExplorer";

import { useLiquidityVault } from "./hooks/useLiquidityVault";
import { useSafeDeal } from "./hooks/useSafeDeal";
import { useSolQuest } from "./hooks/useSolQuest";

import {
  Landmark,
  ShieldCheck,
  Cpu,
  Sparkles,
} from "lucide-react";

/** Address from a link like /?order=... */
const LINKED_ORDER = new URLSearchParams(window.location.search).get("order");

export const App: React.FC = () => {
  const { connected, publicKey } = useWallet();

  const [activeModule, setActiveModule] = useState<"vault" | "deal" | "quests">(LINKED_ORDER ? "deal" : "vault");

  // Liquidity Vault Hook
  const vaultHook = useLiquidityVault();

  // SolQuest Hook
  const questHook = useSolQuest();

  const deal = useSafeDeal(activeModule === "deal", LINKED_ORDER, vaultHook.refetch);

  const error = vaultHook.error ?? deal.error ?? questHook.error;
  const clearError = () => {
    vaultHook.clearError();
    deal.clearError();
    questHook.clearError();
  };
  const tokens = connected
    ? `${vaultHook.tokenABalance.toFixed(2)} USDe · ${vaultHook.tokenBBalance.toFixed(2)} USDC`
    : "Solana devnet";

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0c13] text-slate-100 selection:bg-[#14F195]/20 selection:text-[#14F195]">
      <Navbar network="devnet" balance={vaultHook.solBalance} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {error && (
          <div role="alert" className="flex items-start justify-between gap-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
            <span className="break-words min-w-0">{error}</span>
            <button onClick={clearError} className="font-bold">✕</button>
          </div>
        )}

        {/* Module Switcher Tabs */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#12131d] border border-white/10 p-2 rounded-2xl">
          <div className="flex space-x-2 w-full sm:w-auto">
            <button
              onClick={() => setActiveModule("vault")}
              className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center justify-center space-x-2 ${
                activeModule === "vault"
                  ? "bg-gradient-to-r from-[#14F195] to-[#00C278] text-black shadow-lg shadow-[#14F195]/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Landmark className="w-4 h-4" />
              <span>Хранилище</span>
            </button>
            <button
              onClick={() => setActiveModule("deal")}
              className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center justify-center space-x-2 ${
                activeModule === "deal"
                  ? "bg-gradient-to-r from-sky-400 to-[#14F195] text-black shadow-lg shadow-sky-400/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Безопасная покупка</span>
            </button>
            <button
              onClick={() => setActiveModule("quests")}
              className={`flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-black transition-all flex items-center justify-center space-x-2 ${
                activeModule === "quests"
                  ? "bg-gradient-to-r from-[#9945FF] to-[#7928CA] text-white shadow-lg shadow-[#9945FF]/20"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>SolQuest</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-400 px-3 py-1 bg-white/5 rounded-xl border border-white/5 flex items-center space-x-1.5">
            <span>{tokens}</span>
          </div>
        </div>

        {/* ======================================================== */}
        {/* MODULE 1: LIQUIDITY VAULT */}
        {/* ======================================================== */}
        {activeModule === "vault" && (
          <div className="space-y-8">
            {/* Hero Section */}
            <div className="relative rounded-3xl bg-gradient-to-b from-[#161826] to-[#0f1019] border border-white/10 p-8 sm:p-10 overflow-hidden shadow-2xl">
              <div className="absolute top-0 right-0 -mt-12 -mr-12 w-96 h-96 bg-[#14F195]/15 rounded-full blur-3xl pointer-events-none"></div>
              <div className="absolute bottom-0 left-1/3 -mb-12 w-80 h-80 bg-[#9945FF]/15 rounded-full blur-3xl pointer-events-none"></div>

              <div className="relative z-10 max-w-3xl">
                <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-[#14F195] font-semibold mb-4">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Средства хранит программа, а не человек</span>
                </div>
                <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
                  Хранилище ликвидности
                </h1>
                <p className="mt-4 text-base sm:text-lg text-slate-300">
                  Внесите токены в общее хранилище и получите доли. Программа размещает средства в пуле Raydium CLMM, а собранные комиссии увеличивают стоимость каждой доли.
                </p>
              </div>
            </div>

            {!connected ? (
              <div className="rounded-2xl border border-dashed border-white/20 bg-white/[0.02] p-12 text-center">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-tr from-[#14F195] to-[#9945FF] p-0.5 mb-4">
                  <div className="w-full h-full bg-[#12131c] rounded-[14px] flex items-center justify-center">
                    <Cpu className="w-8 h-8 text-[#14F195]" />
                  </div>
                </div>
                <h3 className="text-xl font-bold text-white mb-2">Подключите кошелёк Solana</h3>
                <p className="text-sm text-slate-400 max-w-md mx-auto mb-6">
                  Подойдёт Phantom или другой кошелёк Solana в режиме devnet.
                </p>
              </div>
            ) : (
              <>
                {/* Vault Overview Card */}
                <VaultOverviewCard vault={vaultHook.vaultData} />

                {/* Main 2-Column Section */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* User Vault Card */}
                  <UserVaultCard
                    userCard={vaultHook.userCard}
                    vault={vaultHook.vaultData}
                    tokenABalance={vaultHook.tokenABalance}
                    shareBalance={vaultHook.shareBalance}
                    onOpenCard={vaultHook.openUserCard}
                    onDeposit={vaultHook.depositTokens}
                    onWithdraw={vaultHook.withdrawShares}
                  />

                  {/* Raydium CLMM Admin Section */}
                  <RaydiumClmmSection
                    vault={vaultHook.vaultData}
                    isAdmin={vaultHook.isAdmin}
                    tokenABalance={vaultHook.tokenABalance}
                    onSwap={vaultHook.swap}
                    onOpen={vaultHook.openPosition}
                    onCollect={vaultHook.collectFees}
                    onClose={vaultHook.closePosition}
                    onTrade={vaultHook.trade}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {activeModule === "deal" && (
          <div className="space-y-8">
            <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-[#132430] to-[#0f1019] p-8 shadow-2xl sm:p-10">
              <h1 className="text-3xl font-black text-white sm:text-5xl">Безопасная покупка</h1>
              <p className="mt-4 max-w-3xl text-base text-slate-300 sm:text-lg">
                Покупайте у незнакомых продавцов без риска потерять предоплату. Деньги хранит программа и отдаёт их продавцу, только когда товар получен.
              </p>
            </div>
            {connected && publicKey ? (
              <SafeDealSection
                deal={deal}
                me={publicKey.toBase58()}
                usdcBalance={vaultHook.tokenBBalance}
                shareBalance={vaultHook.shareBalance}
                sharePrice={vaultHook.vaultData?.sharePrice ?? 1}
              />
            ) : (
              <p className="rounded-2xl border border-dashed border-white/20 p-12 text-center text-slate-300">
                Подключите кошелёк, чтобы создать заказ или оплатить его по ссылке.
              </p>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* MODULE 2: SOLQUEST */}
        {/* ======================================================== */}
        {activeModule === "quests" && (
          <div className="space-y-8">
            <div className="rounded-3xl bg-gradient-to-b from-[#181528] to-[#0f1019] border border-white/10 p-8 sm:p-10 shadow-2xl">
              <h2 className="text-3xl font-black text-white">SolQuest: опыт и награды</h2>
              <p className="text-slate-300 mt-2 text-sm">
                Профиль в блокчейне, счётчик активности и наградные токены QUEST за действия.
              </p>
            </div>

            {connected && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <ProfileCard
                  profile={questHook.profile}
                  pdaAddress={questHook.pdaAddress}
                  loading={questHook.loading}
                  onCreateProfile={questHook.createProfile}
                  onRefresh={questHook.refetch}
                />
                <CounterSection
                  counter={questHook.profile ? questHook.profile.counter : 0}
                  hasProfile={!!questHook.profile}
                  onIncrement={questHook.incrementCounter}
                />
                <TokenSection
                  tokenBalance={questHook.tokenBalance}
                  claimableAmount={questHook.claimableRewards}
                  tokenMint={questHook.rewardMint}
                  hasProfile={!!questHook.profile}
                  onClaim={questHook.claimRewards}
                  onTransfer={questHook.transferRewards}
                />
                <div className="lg:col-span-3">
                  <PdaExplorer
                    programId={questHook.programId}
                    walletPubkey={publicKey?.toBase58() ?? null}
                    pdaAddress={questHook.pdaAddress}
                    bump={questHook.pdaBump}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-white/10 bg-[#0c0d14] py-6 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Учебный проект · Solana devnet, токены тестовые</span>
          <span className="font-mono text-slate-400">
            Программа хранилища: <code className="text-[#14F195]">{vaultHook.programId}</code>
          </span>
        </div>
      </footer>
    </div>
  );
};
export default App;
