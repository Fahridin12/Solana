// Steps shared by the tests and the demo script.
import { Program } from "@anchor-lang/core";
import { Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { fetchPool, quoteSwap, traderSwapIx } from "../app/src/lib/raydium";
import { VaultClient } from "../app/src/lib/vault";
import { send } from "./common";

const SLIPPAGE = 0.01;

/** Swap through the vault with min_amount_out = quote - 1% */
export async function vaultSwap(client: VaultClient, admin: Keypair, poolKey: PublicKey, amount: BN, aToB: boolean) {
  const pool = await fetchPool(client.raydium, poolKey);
  const { out } = quoteSwap(pool, amount.toNumber(), aToB);
  const minOut = new BN(Math.max(1, Math.floor(out * (1 - SLIPPAGE))));
  return send(await client.swap(admin.publicKey, pool, amount, minOut, aToB), [admin]);
}

export async function openPosition(client: VaultClient, admin: Keypair, poolKey: PublicKey) {
  const pool = await fetchPool(client.raydium, poolKey);
  const state = await client.state();
  const nft = Keypair.generate();
  const { instructions } = await client.openPosition(
    admin.publicKey,
    pool,
    nft.publicKey,
    state.totalVaultTokens,
    state.totalVaultTokensB,
  );
  return send(instructions, [admin, nft]);
}

/** An outside trader sells A and buys it back: the price returns, the fees stay in the pool. */
export async function traderRoundTrip(raydium: Program<any>, trader: Keypair, poolKey: PublicKey, amount: number) {
  let pool = await fetchPool(raydium, poolKey);
  const out = Math.floor(quoteSwap(pool, amount, true).out * (1 - SLIPPAGE));
  await send([await traderSwapIx(raydium, pool, trader.publicKey, amount, out, true)], [trader]);
  pool = await fetchPool(raydium, poolKey);
  const back = Math.floor(quoteSwap(pool, out, false).out * (1 - SLIPPAGE));
  return send([await traderSwapIx(raydium, pool, trader.publicKey, out, back, false)], [trader]);
}

export async function collectFees(client: VaultClient, admin: Keypair, poolKey: PublicKey) {
  const pool = await fetchPool(client.raydium, poolKey);
  return send(await client.collectFees(admin.publicKey, pool, await client.state()), [admin]);
}

export async function closePosition(client: VaultClient, admin: Keypair, poolKey: PublicKey) {
  const pool = await fetchPool(client.raydium, poolKey);
  return send(await client.closePosition(admin.publicKey, pool, await client.state(), SLIPPAGE), [admin]);
}
