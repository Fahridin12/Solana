// The whole Demo Day path from the command line. The KEYPAIR wallet must be the vault administrator.
// Also a backup if the browser fails: every step prints an Explorer link.
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import * as fs from "fs";
import { UNIT, VaultClient } from "../app/src/lib/vault";
import { CONFIG_PATH, connection, loadKeypair, programs, send } from "./common";
import { closePosition, collectFees, openPosition, traderRoundTrip, vaultSwap } from "./scenario";

async function main() {
  const wallet = loadKeypair();
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const pool = new PublicKey(config.pool);
  const { vault, raydium } = programs(wallet);
  const client = new VaultClient(vault, raydium, new PublicKey(config.mintA), new PublicKey(config.mintB));
  const user = wallet.publicKey;

  const step = async (name: string, action: () => Promise<string>) => {
    const signature = await action();
    const s = await client.state();
    console.log(`\n${name}`);
    console.log(`  reserve: ${s.totalVaultTokens / UNIT} USDe + ${s.totalVaultTokensB / UNIT} USDC, shares: ${s.totalShares / UNIT}`);
    console.log(`  https://explorer.solana.com/tx/${signature}?cluster=devnet`);
  };

  if (!(await client.card(user))) await step("Open user card", async () => send([await client.openCard(user)], [wallet]));
  await step("1. Deposit 1000 USDe", async () => send(await client.deposit(user, new BN(1000 * UNIT)), [wallet]));
  await step("2. Swap half to USDC on Raydium", async () =>
    vaultSwap(client, wallet, pool, (await client.state()).totalVaultTokens.divn(2), true),
  );
  await step("3. Open CLMM position", () => openPosition(client, wallet, pool));
  await step("   Outside trader swaps 3000 USDe there and back", () => traderRoundTrip(raydium, wallet, pool, 3000 * UNIT));
  await step("4. Collect fees", () => collectFees(client, wallet, pool));
  await step("5. Close position", () => closePosition(client, wallet, pool));
  await step("6. Withdraw everything", async () => {
    const shares = await getAccount(connection, getAssociatedTokenAddressSync(client.addr.shareMint, user));
    return send(await client.withdraw(user, new BN(shares.amount.toString())), [wallet]);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
