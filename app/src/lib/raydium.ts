// Minimal client for the Raydium CLMM program: addresses, price maths and swaps.
import { Program } from "@anchor-lang/core";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Connection, PublicKey, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const TICKS_PER_ARRAY = 60;
const FEE_DENOMINATOR = 1_000_000;
const Q64 = 2 ** 64;

const i32be = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setInt32(0, n, false);
  return b;
};
const seed = (s: string) => new TextEncoder().encode(s);
const pda = (programId: PublicKey, ...seeds: Uint8Array[]) =>
  PublicKey.findProgramAddressSync(seeds, programId)[0];

export interface Pool {
  address: PublicKey;
  ammConfig: PublicKey;
  mintA: PublicKey;
  mintB: PublicKey;
  vaultA: PublicKey;
  vaultB: PublicKey;
  observation: PublicKey;
  tickSpacing: number;
  tickCurrent: number;
  /** sqrt(price of A in B) */
  sqrtPrice: number;
  liquidity: number;
  /** trading fee as a fraction, for example 0.0025 */
  feeRate: number;
}

export function poolAddresses(programId: PublicKey, ammConfig: PublicKey, mintA: PublicKey, mintB: PublicKey) {
  const pool = pda(programId, seed("pool"), ammConfig.toBytes(), mintA.toBytes(), mintB.toBytes());
  return {
    pool,
    vaultA: pda(programId, seed("pool_vault"), pool.toBytes(), mintA.toBytes()),
    vaultB: pda(programId, seed("pool_vault"), pool.toBytes(), mintB.toBytes()),
    observation: pda(programId, seed("observation"), pool.toBytes()),
    bitmap: pda(programId, seed("pool_tick_array_bitmap_extension"), pool.toBytes()),
  };
}

export const tickArrayStart = (tick: number, spacing: number) =>
  Math.floor(tick / (TICKS_PER_ARRAY * spacing)) * TICKS_PER_ARRAY * spacing;

export const tickArrayAddress = (programId: PublicKey, pool: PublicKey, start: number) =>
  pda(programId, seed("tick_array"), pool.toBytes(), i32be(start));

export const personalPositionAddress = (programId: PublicKey, nftMint: PublicKey) =>
  pda(programId, seed("position"), nftMint.toBytes());

export const nftAccountAddress = (nftMint: PublicKey, owner: PublicKey) =>
  getAssociatedTokenAddressSync(nftMint, owner, true, TOKEN_2022_PROGRAM_ID);

export async function fetchPool(raydium: Program<any>, address: PublicKey): Promise<Pool> {
  const accounts = raydium.account as any;
  const p = await accounts.poolState.fetch(address);
  const cfg = await accounts.ammConfig.fetch(p.ammConfig);
  return {
    address,
    ammConfig: p.ammConfig,
    mintA: p.tokenMint0,
    mintB: p.tokenMint1,
    vaultA: p.tokenVault0,
    vaultB: p.tokenVault1,
    observation: p.observationKey,
    tickSpacing: p.tickSpacing,
    tickCurrent: p.tickCurrent,
    sqrtPrice: Number(p.sqrtPriceX64.toString()) / Q64,
    liquidity: Number(p.liquidity.toString()),
    feeRate: cfg.tradeFeeRate / FEE_DENOMINATOR,
  };
}

export const sqrtPriceAtTick = (tick: number) => Math.pow(1.0001, tick / 2);

/**
 * Expected output for a swap that stays inside the current liquidity range, and the pool
 * price after it. Good for a quote: min_amount_out on chain protects the real trade.
 */
export function quoteSwap(pool: Pick<Pool, "sqrtPrice" | "liquidity" | "feeRate">, amountIn: number, aToB: boolean) {
  const { sqrtPrice: s, liquidity: L } = pool;
  if (L === 0 || amountIn <= 0) return { out: 0, sqrtPriceAfter: s };
  const input = amountIn * (1 - pool.feeRate);
  if (aToB) {
    const after = (L * s) / (L + input * s);
    return { out: Math.floor(L * (s - after)), sqrtPriceAfter: after };
  }
  const after = s + input / L;
  return { out: Math.floor(L * (1 / s - 1 / after)), sqrtPriceAfter: after };
}

/** Token amounts behind `liquidity` in a tick range at the given sqrt price. */
export function amountsForLiquidity(liquidity: number, sqrtPrice: number, tickLower: number, tickUpper: number) {
  const lo = sqrtPriceAtTick(tickLower);
  const hi = sqrtPriceAtTick(tickUpper);
  const s = Math.min(Math.max(sqrtPrice, lo), hi);
  return { a: liquidity * (1 / s - 1 / hi), b: liquidity * (s - lo) };
}

/** Which token limits the position, so that neither maximum is exceeded. */
export function chooseBase(pool: Pool, tickLower: number, tickUpper: number, maxA: number, maxB: number) {
  const unit = amountsForLiquidity(1, pool.sqrtPrice, tickLower, tickUpper);
  const liquidityFromA = unit.a > 0 ? maxA / unit.a : Infinity;
  const liquidityFromB = unit.b > 0 ? maxB / unit.b : Infinity;
  return { baseA: liquidityFromA <= liquidityFromB };
}

/** Existing tick arrays in the direction of the swap, starting from the current one. */
export async function swapTickArrays(connection: Connection, programId: PublicKey, pool: Pool, aToB: boolean) {
  const size = TICKS_PER_ARRAY * pool.tickSpacing;
  const first = tickArrayStart(pool.tickCurrent, pool.tickSpacing);
  // when selling B at the very edge Raydium may start from the neighbouring array
  const steps = aToB ? [0, -1, -2] : [-1, 0, 1, 2];
  const keys = steps.map((i) => tickArrayAddress(programId, pool.address, first + i * size));
  const infos = await connection.getMultipleAccountsInfo(keys);
  return keys
    .filter((_, i) => infos[i])
    .map((pubkey) => ({ pubkey, isSigner: false, isWritable: true }));
}

/** A direct Raydium swap by an ordinary trader (not by the vault). */
export async function traderSwapIx(
  raydium: Program<any>,
  pool: Pool,
  trader: PublicKey,
  amountIn: number,
  minOut: number,
  aToB: boolean,
): Promise<TransactionInstruction> {
  const ataA = getAssociatedTokenAddressSync(pool.mintA, trader);
  const ataB = getAssociatedTokenAddressSync(pool.mintB, trader);
  return raydium.methods
    .swapV2(new BN(amountIn), new BN(minOut), new BN(0), true)
    .accountsPartial({
      payer: trader,
      ammConfig: pool.ammConfig,
      poolState: pool.address,
      inputTokenAccount: aToB ? ataA : ataB,
      outputTokenAccount: aToB ? ataB : ataA,
      inputVault: aToB ? pool.vaultA : pool.vaultB,
      outputVault: aToB ? pool.vaultB : pool.vaultA,
      observationState: pool.observation,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      memoProgram: MEMO_PROGRAM_ID,
      inputVaultMint: aToB ? pool.mintA : pool.mintB,
      outputVaultMint: aToB ? pool.mintB : pool.mintA,
    })
    .remainingAccounts(await swapTickArrays(raydium.provider.connection, raydium.programId, pool, aToB))
    .instruction();
}
