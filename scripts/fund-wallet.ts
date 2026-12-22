// Prepare a wallet for the demo: npm run fund -- <address> [--sol 0.5] [--admin]
//   --sol N   also send N devnet SOL
//   --admin   hand the vault administrator role over to this wallet
import { PublicKey, SystemProgram } from "@solana/web3.js";
import * as fs from "fs";
import { VaultClient } from "../app/src/lib/vault";
import { CONFIG_PATH, loadKeypair, mintTokens, programs, send } from "./common";

async function main() {
  const args = process.argv.slice(2);
  if (!args[0]) throw new Error("Usage: npm run fund -- <address> [--sol 0.5] [--admin]");
  const wallet = new PublicKey(args[0]);
  const admin = loadKeypair();
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const [mintA, mintB] = [new PublicKey(config.mintA), new PublicKey(config.mintB)];

  await mintTokens(admin, mintA, wallet, 10_000);
  await mintTokens(admin, mintB, wallet, 10_000);
  console.log("Sent 10,000 test USDe and 10,000 test USDC");

  const solIndex = args.indexOf("--sol");
  if (solIndex > 0) {
    const sol = Number(args[solIndex + 1]);
    if (!(sol > 0 && sol <= 5)) throw new Error("--sol must be between 0 and 5");
    await send(
      [SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: wallet, lamports: Math.round(sol * 1e9) })],
      [admin],
    );
    console.log(`Sent ${sol} SOL`);
  }
  if (args.includes("--admin")) {
    const { vault, raydium } = programs(admin);
    const client = new VaultClient(vault, raydium, mintA, mintB);
    await send([await client.transferAdmin(admin.publicKey, wallet)], [admin]);
    console.log("This wallet is now the vault administrator");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
