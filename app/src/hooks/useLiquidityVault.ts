import { useCallback, useEffect, useMemo, useState } from "react";
import { AnchorProvider, Program } from "@anchor-lang/core";
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, Signer, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";

import config from "../config.json";
import raydiumIdl from "../idl/raydium_clmm.json";
import vaultIdl from "../idl/liquidity_vault.json";
import { amountsForLiquidity, fetchPool, quoteSwap, traderSwapIx } from "../lib/raydium";
import { errorText, sendTx } from "../lib/tx";
import { UNIT, VaultClient } from "../lib/vault";

const MINT_A = new PublicKey(config.mintA);
const MINT_B = new PublicKey(config.mintB);
const POOL = new PublicKey(config.pool);

export interface VaultData {
  address: string;
  admin: string;
  /** Reserves of the vault, without the position */
  reserveA: number;
  reserveB: number;
  /** What the open position is worth right now, without uncollected fees */
  positionA: number;
  positionB: number;
  /** Everything valued in Token A at the pool price */
  totalValue: number;
  totalShares: number;
  sharePrice: number;
  /** Price of 1 USDe in USDC */
  poolPrice: number;
  inClmmPosition: boolean;
  tickLower: number;
  tickUpper: number;
  feesA: number;
  feesB: number;
}

export interface UserCardData {
  depositedAmount: number;
}

const toUnits = (tokens: number) => new BN(Math.round(tokens * UNIT));

export function useLiquidityVault() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenABalance, setTokenABalance] = useState(0);
  const [tokenBBalance, setTokenBBalance] = useState(0);
  const [shareBalance, setShareBalance] = useState(0);
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [userCard, setUserCard] = useState<UserCardData | null>(null);

  const ctx = useMemo(() => {
    if (!wallet) return null;
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    const raydium = new Program<any>(raydiumIdl as any, provider);
    const client = new VaultClient(new Program<any>(vaultIdl as any, provider), raydium, MINT_A, MINT_B);
    return { provider, raydium, client, user: wallet.publicKey };
  }, [connection, wallet]);

  const refetch = useCallback(async () => {
    if (!ctx) {
      setSolBalance(null);
      setUserCard(null);
      return;
    }
    const { client, raydium, user } = ctx;
    const balance = (mint: PublicKey) =>
      getAccount(connection, getAssociatedTokenAddressSync(mint, user), "confirmed")
        .then((a) => Number(a.amount) / UNIT)
        .catch(() => 0);
    setLoading(true);
    try {
      const [lamports, a, b, shares, card, state, pool] = await Promise.all([
        connection.getBalance(user),
        balance(MINT_A),
        balance(MINT_B),
        balance(client.addr.shareMint),
        client.card(user),
        client.state(),
        fetchPool(raydium, POOL),
      ]);
      setSolBalance(lamports / LAMPORTS_PER_SOL);
      setTokenABalance(a);
      setTokenBBalance(b);
      setShareBalance(shares);
      setUserCard(card ? { depositedAmount: card.depositedAmount.toNumber() / UNIT } : null);

      let position = { a: 0, b: 0 };
      if (state.inClmmPosition) {
        const p = await client.position(state.positionNftMint);
        position = amountsForLiquidity(Number(p.liquidity.toString()), pool.sqrtPrice, state.tickLower, state.tickUpper);
      }
      const poolPrice = pool.sqrtPrice ** 2;
      const reserveA = state.totalVaultTokens.toNumber() / UNIT;
      const reserveB = state.totalVaultTokensB.toNumber() / UNIT;
      const positionA = position.a / UNIT;
      const positionB = position.b / UNIT;
      const totalShares = state.totalShares.toNumber() / UNIT;
      const totalValue = reserveA + positionA + (reserveB + positionB) / poolPrice;
      setVaultData({
        address: client.addr.vault.toBase58(),
        admin: state.admin.toBase58(),
        reserveA,
        reserveB,
        positionA,
        positionB,
        totalValue,
        totalShares,
        sharePrice: totalShares > 0 ? totalValue / totalShares : 1,
        poolPrice,
        inClmmPosition: state.inClmmPosition,
        tickLower: state.tickLower,
        tickUpper: state.tickUpper,
        feesA: state.totalFeesEarned.toNumber() / UNIT,
        feesB: state.totalFeesEarnedB.toNumber() / UNIT,
      });
    } catch (e) {
      console.error(e);
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [ctx, connection]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  type Ctx = NonNullable<typeof ctx>;
  /** Build, sign, send, refresh. Errors are shown in the banner and passed on to the caller. */
  const run = async (
    build: (c: Ctx) => Promise<{ instructions: TransactionInstruction[]; signers?: Signer[] }>,
  ): Promise<string> => {
    if (!ctx) throw new Error("Кошелёк не подключён");
    setError(null);
    try {
      const { instructions, signers } = await build(ctx);
      const signature = await sendTx(ctx.provider, instructions, signers);
      await refetch();
      return signature;
    } catch (e) {
      console.error(e);
      setError(errorText(e));
      throw e;
    }
  };

  const openUserCard = () => run(async (c) => ({ instructions: [await c.client.openCard(c.user)] }));

  const depositTokens = (amount: number) =>
    run(async (c) => ({ instructions: await c.client.deposit(c.user, toUnits(amount)) }));

  const withdrawShares = (shares: number) =>
    run(async (c) => ({ instructions: await c.client.withdraw(c.user, toUnits(shares)) }));

  const swap = (amount: number, aToB: boolean, slippage: number) =>
    run(async (c) => {
      const pool = await fetchPool(c.raydium, POOL);
      const { out } = quoteSwap(pool, amount * UNIT, aToB);
      const minOut = new BN(Math.max(1, Math.floor(out * (1 - slippage))));
      return { instructions: await c.client.swap(c.user, pool, toUnits(amount), minOut, aToB) };
    });

  const openPosition = () =>
    run(async (c) => {
      const [pool, state] = await Promise.all([fetchPool(c.raydium, POOL), c.client.state()]);
      const nft = Keypair.generate();
      const { instructions } = await c.client.openPosition(
        c.user,
        pool,
        nft.publicKey,
        state.totalVaultTokens,
        state.totalVaultTokensB,
      );
      return { instructions, signers: [nft] };
    });

  const collectFees = () =>
    run(async (c) => {
      const [pool, state] = await Promise.all([fetchPool(c.raydium, POOL), c.client.state()]);
      return { instructions: await c.client.collectFees(c.user, pool, state) };
    });

  const closePosition = (slippage: number) =>
    run(async (c) => {
      const [pool, state] = await Promise.all([fetchPool(c.raydium, POOL), c.client.state()]);
      return { instructions: await c.client.closePosition(c.user, pool, state, slippage) };
    });

  /** An ordinary trade from the user's own wallet: this is where the vault's fees come from. */
  const trade = (amount: number, slippage: number) =>
    run(async (c) => {
      const pool = await fetchPool(c.raydium, POOL);
      const first = quoteSwap(pool, amount * UNIT, true);
      const minOut = Math.floor(first.out * (1 - slippage));
      const second = quoteSwap({ ...pool, sqrtPrice: first.sqrtPriceAfter }, minOut, false);
      return {
        instructions: [
          await traderSwapIx(c.raydium, pool, c.user, Math.round(amount * UNIT), minOut, true),
          await traderSwapIx(c.raydium, pool, c.user, minOut, Math.floor(second.out * (1 - slippage)), false),
        ],
      };
    });

  return {
    loading,
    error,
    clearError: () => setError(null),
    solBalance,
    tokenABalance,
    tokenBBalance,
    shareBalance,
    vaultData,
    userCard,
    isAdmin: !!wallet && vaultData?.admin === wallet.publicKey.toBase58(),
    openUserCard,
    depositTokens,
    withdrawShares,
    swap,
    openPosition,
    collectFees,
    closePosition,
    trade,
    refetch,
    programId: vaultIdl.address,
  };
}
