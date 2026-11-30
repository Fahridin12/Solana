import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { Program, AnchorProvider, BN, Idl } from "@coral-xyz/anchor";
import {
  getAssociatedTokenAddressSync,
  getAccount,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

import idl from "../idl/liquidity_vault.json";
import vaultConfig from "../vaultConfig.json";

export interface VaultData {
  address: string;
  admin: string;
  tokenAMint: string;
  tokenBMint: string;
  shareMint: string;
  totalVaultTokens: number;
  totalShares: number;
  sharePrice: number; // Vault tokens per 1 share
  inClmmPosition: boolean;
  tickLower: number;
  tickUpper: number;
  totalFeesEarned: number;
}

export interface UserCardData {
  user: string;
  depositedAmount: number;
  shares: number;
  ownershipPercentage: number;
  lastDepositTimestamp: number;
}

export function useLiquidityVault() {
  const { connection } = useConnection();
  const wallet = useWallet();

  const [loading, setLoading] = useState(false);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenABalance, setTokenABalance] = useState<number>(0);
  const [shareBalance, setShareBalance] = useState<number>(0);
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [userCard, setUserCard] = useState<UserCardData | null>(null);
  const [userCardPda, setUserCardPda] = useState<string | null>(null);

  const programId = new PublicKey(vaultConfig.programId);
  const tokenAMint = new PublicKey(vaultConfig.tokenAMint);
  const tokenBMint = new PublicKey(vaultConfig.tokenBMint);
  const vaultPda = new PublicKey(vaultConfig.vaultPda);
  const vaultAuthPda = new PublicKey(vaultConfig.vaultAuthPda);

  const getUserCardPda = useCallback(
    (user: PublicKey) => {
      return PublicKey.findProgramAddressSync(
        [Buffer.from("user-card"), vaultPda.toBuffer(), user.toBuffer()],
        programId
      );
    },
    [programId, vaultPda]
  );

  const getProvider = useCallback(() => {
    if (!wallet.publicKey || !wallet.signTransaction || !wallet.signAllTransactions) {
      return null;
    }
    return new AnchorProvider(
      connection,
      wallet as any,
      AnchorProvider.defaultOptions()
    );
  }, [connection, wallet]);

  const getProgram = useCallback(() => {
    const provider = getProvider();
    if (!provider) return null;
    return new Program(idl as Idl, programId, provider);
  }, [getProvider, programId]);

  const fetchVaultState = useCallback(async () => {
    if (!wallet.publicKey) {
      setSolBalance(null);
      setTokenABalance(0);
      setShareBalance(0);
      setUserCard(null);
      return;
    }

    try {
      setLoading(true);

      // SOL balance
      const lamports = await connection.getBalance(wallet.publicKey);
      setSolBalance(lamports / LAMPORTS_PER_SOL);

      // User Card PDA
      const [cardPda] = getUserCardPda(wallet.publicKey);
      setUserCardPda(cardPda.toBase58());

      const program = getProgram();
      if (program) {
        // Fetch VaultState
        try {
          const vAcc: any = await program.account.vaultState.fetch(vaultPda);
          if (vAcc) {
            const totalTokens = vAcc.totalVaultTokens ? vAcc.totalVaultTokens.toNumber() / 1e6 : 0;
            const totalShares = vAcc.totalShares ? vAcc.totalShares.toNumber() / 1e6 : 0;
            const sharePrice = totalShares > 0 ? totalTokens / totalShares : 1.0;

            setVaultData({
              address: vaultPda.toBase58(),
              admin: vAcc.admin.toBase58(),
              tokenAMint: vAcc.tokenAMint.toBase58(),
              tokenBMint: vAcc.tokenBMint.toBase58(),
              shareMint: vAcc.shareMint.toBase58(),
              totalVaultTokens: totalTokens,
              totalShares,
              sharePrice,
              inClmmPosition: !!vAcc.inClmmPosition,
              tickLower: vAcc.tickLower || 0,
              tickUpper: vAcc.tickUpper || 0,
              totalFeesEarned: vAcc.totalFeesEarned ? vAcc.totalFeesEarned.toNumber() / 1e6 : 0,
            });

            // Fetch Share Token balance
            const userShareAta = getAssociatedTokenAddressSync(vAcc.shareMint, wallet.publicKey);
            try {
              const acc = await getAccount(connection, userShareAta);
              setShareBalance(Number(acc.amount) / 1e6);
            } catch {
              setShareBalance(0);
            }
          }
        } catch {
          // Vault might not be initialized yet
        }

        // Fetch UserCard
        try {
          const cAcc: any = await program.account.userCard.fetch(cardPda);
          if (cAcc) {
            const shares = cAcc.shares ? cAcc.shares.toNumber() / 1e6 : 0;
            const totalShares = vaultData ? vaultData.totalShares : 0;
            const ownership = totalShares > 0 ? (shares / totalShares) * 100 : 0;

            setUserCard({
              user: cAcc.user.toBase58(),
              depositedAmount: cAcc.depositedAmount ? cAcc.depositedAmount.toNumber() / 1e6 : 0,
              shares,
              ownershipPercentage: ownership,
              lastDepositTimestamp: cAcc.lastDepositTimestamp ? cAcc.lastDepositTimestamp.toNumber() : 0,
            });
          }
        } catch {
          setUserCard(null);
        }
      }

      // Fetch Token A balance
      const userTokenAAta = getAssociatedTokenAddressSync(tokenAMint, wallet.publicKey);
      try {
        const acc = await getAccount(connection, userTokenAAta);
        setTokenABalance(Number(acc.amount) / 1e6);
      } catch {
        setTokenABalance(0);
      }
    } catch (e) {
      console.error("Error fetching Liquidity Vault data:", e);
    } finally {
      setLoading(false);
    }
  }, [wallet.publicKey, connection, getUserCardPda, getProgram, vaultPda, tokenAMint, vaultData]);

  useEffect(() => {
    fetchVaultState();
  }, [fetchVaultState]);

  // Open User Position Card (Week 8)
  const openUserCard = async () => {
    const program = getProgram();
    if (!program || !wallet.publicKey) throw new Error("Wallet not connected");

    const [cardPda] = getUserCardPda(wallet.publicKey);
    const tx = await program.methods
      .openPosition()
      .accounts({
        userCard: cardPda,
        vault: vaultPda,
        user: wallet.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await connection.confirmTransaction(tx, "confirmed");
    await fetchVaultState();
    return tx;
  };

  // Deposit Tokens (Week 9)
  const depositTokens = async (amount: number) => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !vaultData) throw new Error("Wallet or vault not ready");

    const [cardPda] = getUserCardPda(wallet.publicKey);
    const shareMint = new PublicKey(vaultData.shareMint);
    const userTokenA = getAssociatedTokenAddressSync(tokenAMint, wallet.publicKey);
    const userShareAta = getAssociatedTokenAddressSync(shareMint, wallet.publicKey);

    const baseAmount = new BN(Math.floor(amount * 1e6));

    const tx = await program.methods
      .deposit(baseAmount)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        userCard: cardPda,
        userTokenA,
        vaultTokenA: new PublicKey(vaultConfig.tokenAMint), // or vault token account
        shareMint,
        userShareAccount: userShareAta,
        user: wallet.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    await connection.confirmTransaction(tx, "confirmed");
    await fetchVaultState();
    return tx;
  };

  // Withdraw Tokens by Burning Shares (Week 10)
  const withdrawShares = async (shares: number) => {
    const program = getProgram();
    if (!program || !wallet.publicKey || !vaultData) throw new Error("Wallet or vault not ready");

    const [cardPda] = getUserCardPda(wallet.publicKey);
    const shareMint = new PublicKey(vaultData.shareMint);
    const userTokenA = getAssociatedTokenAddressSync(tokenAMint, wallet.publicKey);
    const userShareAta = getAssociatedTokenAddressSync(shareMint, wallet.publicKey);

    const baseShares = new BN(Math.floor(shares * 1e6));

    const tx = await program.methods
      .withdraw(baseShares)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        userCard: cardPda,
        userTokenA,
        vaultTokenA: new PublicKey(vaultConfig.tokenAMint),
        shareMint,
        userShareAccount: userShareAta,
        user: wallet.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    await connection.confirmTransaction(tx, "confirmed");
    await fetchVaultState();
    return tx;
  };

  return {
    loading,
    solBalance,
    tokenABalance,
    shareBalance,
    vaultData,
    userCard,
    userCardPda,
    openUserCard,
    depositTokens,
    withdrawShares,
    refetch: fetchVaultState,
    config: vaultConfig,
  };
}
