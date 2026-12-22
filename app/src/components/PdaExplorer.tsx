import React from "react";
import { Terminal, Database, Key, ShieldCheck } from "lucide-react";

interface PdaExplorerProps {
  programId: string;
  walletPubkey: string | null;
  pdaAddress: string | null;
  bump: number | null;
}

export const PdaExplorer: React.FC<PdaExplorerProps> = ({
  programId,
  walletPubkey,
  pdaAddress,
  bump,
}) => {
  return (
    <div className="bg-[#151722] border border-white/10 rounded-2xl p-6 mt-6">
      <div className="flex items-center space-x-2 mb-4">
        <Terminal className="w-5 h-5 text-[#14F195]" />
        <h3 className="font-bold text-lg text-white">
          Как вычислен адрес профиля
        </h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-mono">
        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center space-x-1.5 text-slate-400 font-bold mb-2">
            <Key className="w-4 h-4 text-[#9945FF]" />
            <span>1. Исходные данные</span>
          </div>
          <p className="text-slate-300 font-sans mb-2">
            Адрес получается хешированием этих данных:
          </p>
          <div className="bg-black/50 p-2 rounded text-[11px] space-y-1 text-slate-400">
            <div>Префикс: <span className="text-[#14F195]">"user-profile"</span></div>
            <div className="truncate">Кошелёк: <span className="text-white">{walletPubkey || "не подключён"}</span></div>
          </div>
        </div>

        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center space-x-1.5 text-slate-400 font-bold mb-2">
            <ShieldCheck className="w-4 h-4 text-[#14F195]" />
            <span>2. Число bump</span>
          </div>
          <p className="text-slate-300 font-sans mb-2">
            Подбирается так, чтобы у адреса не было приватного ключа:
          </p>
          <div className="bg-black/50 p-2 rounded text-[11px] space-y-1 text-slate-400">
            <div>Bump: <span className="text-yellow-400 font-bold">{bump !== null ? bump : "нет"}</span></div>
            <div>Подписывает: <span className="text-[#9945FF]">только программа</span></div>
          </div>
        </div>

        <div className="bg-[#0c0d14] border border-white/5 rounded-xl p-4">
          <div className="flex items-center space-x-1.5 text-slate-400 font-bold mb-2">
            <Database className="w-4 h-4 text-sky-400" />
            <span>3. Хранение данных</span>
          </div>
          <p className="text-slate-300 font-sans mb-2">
            Как данные лежат в аккаунте (формат Borsh):
          </p>
          <div className="bg-black/50 p-2 rounded text-[11px] space-y-1 text-slate-400">
            <div>Метка типа: <span className="text-sky-300">8 байт</span></div>
            <div>Данные: <span className="text-sky-300">около 240 байт</span></div>
          </div>
        </div>
      </div>

      <div className="mt-4 p-3 bg-black/30 rounded-xl border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between text-xs gap-2">
        <span className="text-slate-400">Адрес профиля (PDA):</span>
        <span className="font-mono text-[#14F195] font-bold break-all">
          {pdaAddress || "Подключите кошелёк"}
        </span>
      </div>
    </div>
  );
};
