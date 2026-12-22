// Wallet button and wallet list in Russian (the library ships only English texts).
import React, { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { BaseWalletMultiButton, WalletModalContext, useWalletModal } from "@solana/wallet-adapter-react-ui";

const LABELS = {
  "change-wallet": "Сменить кошелёк",
  connecting: "Подключение…",
  "copy-address": "Скопировать адрес",
  copied: "Скопировано",
  disconnect: "Отключить",
  "has-wallet": "Подключить",
  "no-wallet": "Подключить кошелёк",
} as const;

export const WalletButton: React.FC = () => <BaseWalletMultiButton labels={LABELS} />;

const WalletList: React.FC = () => {
  const { wallets, select } = useWallet();
  const { setVisible } = useWalletModal();
  const close = useCallback(() => setVisible(false), [setVisible]);
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Выбор кошелька" className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4" onClick={close}>
      <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#151722] p-6" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">Выберите кошелёк</h2>
          <button onClick={close} aria-label="Закрыть" className="px-2 text-slate-400 hover:text-white">✕</button>
        </div>
        {installed.length ? (
          <div className="space-y-2">
            {installed.map(({ adapter }) => (
              <button
                key={adapter.name}
                onClick={() => {
                  select(adapter.name);
                  close();
                }}
                className="flex w-full items-center space-x-3 rounded-xl border border-white/10 bg-white/5 p-3 text-left font-bold text-white hover:bg-white/10"
              >
                <img src={adapter.icon} alt="" className="h-7 w-7" />
                <span>{adapter.name}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-300">
            В этом браузере нет кошелька Solana. Установите Phantom с{" "}
            <a href="https://phantom.com" target="_blank" rel="noreferrer" className="text-[#14F195] underline">официального сайта</a>{" "}
            и обновите страницу.
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
};

export const WalletListProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [visible, setVisible] = useState(false);
  return (
    <WalletModalContext.Provider value={{ visible, setVisible }}>
      {children}
      {visible && <WalletList />}
    </WalletModalContext.Provider>
  );
};
