import "./polyfills";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./index.css";
import React, { useMemo } from "react";
import ReactDOM from "react-dom/client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { UnsafeBurnerWalletAdapter } from "@solana/wallet-adapter-unsafe-burner";
import App from "./App";
import config from "./config.json";

const Root: React.FC = () => {
  // Phantom, Solflare and other wallets register themselves (Wallet Standard).
  // The throwaway burner wallet is only for tests against a local validator.
  const wallets = useMemo(() => (config.cluster === "localnet" ? [new UnsafeBurnerWalletAdapter()] : []), []);
  return (
    <ConnectionProvider endpoint={config.rpcUrl} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <App />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
};

ReactDOM.createRoot(document.getElementById("root")!).render(<Root />);
