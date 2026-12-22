import React, { useState } from "react";
import { ArrowRightLeft, Briefcase, Coins, ExternalLink, SlidersHorizontal, Users } from "lucide-react";
import { VaultData } from "../hooks/useLiquidityVault";
import { sqrtPriceAtTick } from "../lib/raydium";

interface Props {
  vault: VaultData | null;
  isAdmin: boolean;
  tokenABalance: number;
  onSwap: (amount: number, aToB: boolean, slippage: number) => Promise<string>;
  onOpen: () => Promise<string>;
  onCollect: () => Promise<string>;
  onClose: (slippage: number) => Promise<string>;
  onTrade: (amount: number, slippage: number) => Promise<string>;
}

const button = "w-full font-bold text-xs py-2.5 rounded-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed";
const input = "w-full bg-[#0c0d14] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white";

export const RaydiumClmmSection: React.FC<Props> = (props) => {
  const { vault, isAdmin, tokenABalance } = props;
  const [slippage, setSlippage] = useState("1.0");
  const [swapAmount, setSwapAmount] = useState("");
  const [aToB, setAToB] = useState(true);
  const [tradeAmount, setTradeAmount] = useState("3000");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; tx: string } | null>(null);

  const act = async (text: string, action: () => Promise<string>) => {
    setBusy(true);
    setDone(null);
    try {
      setDone({ text, tx: await action() });
    } catch {
      // the error is already shown in the banner
    } finally {
      setBusy(false);
    }
  };

  const slip = Math.min(Math.max(parseFloat(slippage) || 0, 0), 50) / 100;
  const inPosition = !!vault?.inClmmPosition;
  const reserve = vault ? (aToB ? vault.reserveA : vault.reserveB) : 0;
  const amount = parseFloat(swapAmount) || 0;
  const trade = parseFloat(tradeAmount) || 0;
  const blocked = busy || !isAdmin || !vault;
  const price = (tick: number) => (sqrtPriceAtTick(tick) ** 2).toFixed(3);

  return (
    <div className="bg-[#151722] border border-white/10 rounded-2xl p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <SlidersHorizontal className="w-5 h-5 text-amber-400" />
          <h3 className="font-bold text-lg text-white">Raydium CLMM (недели 11–13)</h3>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-md bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
          {isAdmin ? "Вы администратор" : "Только для администратора"}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3 mb-5 text-xs">
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px]">Цена в пуле</span>
          <span className="font-bold text-white font-mono">{vault ? vault.poolPrice.toFixed(4) : "—"}</span>
          <span className="text-[10px] text-slate-500 block">USDC за 1 USDe</span>
        </div>
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px]">Диапазон позиции</span>
          <span className="font-bold text-[#14F195] font-mono">
            {vault && inPosition ? `${price(vault.tickLower)} – ${price(vault.tickUpper)}` : "нет позиции"}
          </span>
          <span className="text-[10px] text-slate-500 block">
            {vault && inPosition ? `ticks ${vault.tickLower} … ${vault.tickUpper}` : "откроется ±600 ticks (≈ ±6%)"}
          </span>
        </div>
        <label className="bg-[#0c0d14] border border-white/5 rounded-xl p-3">
          <span className="text-slate-400 block text-[10px]">Проскальзывание, %</span>
          <input
            type="number"
            step="0.1"
            min="0"
            value={slippage}
            onChange={(e) => setSlippage(e.target.value)}
            className="w-full bg-transparent font-bold text-[#9945FF] font-mono outline-none"
          />
          <span className="text-[10px] text-slate-500 block">не больше этого</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white/5 border border-white/5 rounded-xl p-4 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-white">
            <ArrowRightLeft className="w-4 h-4 text-sky-400" />
            <span>1. Обмен средств vault</span>
          </div>
          <div className="flex space-x-2 text-[11px]">
            {[true, false].map((dir) => (
              <button
                key={String(dir)}
                onClick={() => {
                  setAToB(dir);
                  setSwapAmount("");
                }}
                className={`flex-1 rounded-lg py-1.5 font-bold ${aToB === dir ? "bg-sky-500 text-black" : "bg-white/5 text-slate-400"}`}
              >
                {dir ? "USDe → USDC" : "USDC → USDe"}
              </button>
            ))}
          </div>
          <div className="flex space-x-2">
            <input
              type="number"
              step="any"
              placeholder={`в резерве ${reserve.toFixed(2)}`}
              value={swapAmount}
              onChange={(e) => setSwapAmount(e.target.value)}
              className={input}
            />
            <button
              onClick={() => setSwapAmount(aToB ? (Math.floor(reserve * 5e5) / 1e6).toString() : reserve.toString())}
              className="px-2 rounded-lg bg-white/10 text-[10px] font-bold text-slate-300 whitespace-nowrap"
            >
              {aToB ? "Половина" : "Всё"}
            </button>
          </div>
          <button
            onClick={() => act("Обмен через Raydium выполнен", () => props.onSwap(amount, aToB, slip))}
            disabled={blocked || inPosition || amount <= 0 || amount > reserve}
            className={`${button} bg-sky-500 hover:bg-sky-400 text-black`}
          >
            Обменять
          </button>
        </div>

        <div className="bg-white/5 border border-white/5 rounded-xl p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-white">
            <Briefcase className="w-4 h-4 text-amber-400" />
            <span>2. Позиция в пуле</span>
          </div>
          <p className="text-[11px] text-slate-400">
            {vault && inPosition
              ? `В позиции ${vault.positionA.toFixed(2)} USDe и ${vault.positionB.toFixed(2)} USDC. Депозиты и вывод на паузе.`
              : "Нужны оба токена, поэтому сначала обменяйте половину. Средства встанут вокруг текущей цены."}
          </p>
          {inPosition ? (
            <button
              onClick={() => act("Позиция закрыта, vault открыт для вывода", () => props.onClose(slip))}
              disabled={blocked}
              className={`${button} bg-rose-500 hover:bg-rose-400 text-white`}
            >
              Закрыть позицию
            </button>
          ) : (
            <button
              onClick={() => act("Позиция открыта", props.onOpen)}
              disabled={blocked || !vault || vault.reserveA <= 0 || vault.reserveB <= 0}
              className={`${button} bg-amber-500 hover:bg-amber-400 text-black`}
            >
              Открыть позицию
            </button>
          )}
        </div>

        <div className="bg-white/5 border border-white/5 rounded-xl p-4 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-white">
            <Users className="w-4 h-4 text-[#9945FF]" />
            <span>3. Сделка обычного трейдера</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Ваш кошелёк продаёт USDe и тут же покупает обратно. Пул берёт 0,25% с каждой сделки, часть достаётся vault.
          </p>
          <input
            type="number"
            step="any"
            value={tradeAmount}
            onChange={(e) => setTradeAmount(e.target.value)}
            className={input}
          />
          <button
            onClick={() => act("Сделка прошла, комиссия осталась в пуле", () => props.onTrade(trade, Math.max(slip, 0.01)))}
            disabled={busy || !vault || trade <= 0 || trade > tokenABalance}
            className={`${button} bg-[#9945FF] hover:opacity-90 text-white`}
          >
            Поторговать в пуле
          </button>
        </div>

        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 flex flex-col justify-between space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
            <Coins className="w-4 h-4" />
            <span>4. Комиссии</span>
          </div>
          <p className="text-[11px] text-slate-400">
            Собранное попадает в vault, а число share-токенов не меняется, поэтому каждая доля дорожает.
          </p>
          <button
            onClick={() => act("Комиссии собраны в vault", props.onCollect)}
            disabled={blocked || !inPosition}
            className={`${button} bg-emerald-400 hover:bg-emerald-300 text-black`}
          >
            Собрать комиссии
          </button>
        </div>
      </div>

      {busy && <p className="mt-4 text-xs text-slate-400">Подтвердите транзакцию в кошельке и дождитесь сети…</p>}
      {done && (
        <div className="mt-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between">
          <span>{done.text}</span>
          <a
            href={`https://explorer.solana.com/tx/${done.tx}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
            className="text-[#14F195] underline flex items-center space-x-1"
          >
            <span>Explorer</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
};
