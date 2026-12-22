// Creates everything the site needs: test tokens, a Raydium pool, the vault and the SolQuest config.
// Run once after both programs are deployed: npm run setup
import { PublicKey, SystemProgram } from "@solana/web3.js";
import BN from "bn.js";
import * as fs from "fs";
import { UNIT, VaultClient } from "../app/src/lib/vault";
import { CONFIG_PATH, RPC_URL, connection, createMint, createMintPair, createPool, loadKeypair, mintTokens, programs, send } from "./common";

async function main() {
  const admin = loadKeypair();
  const { vault, raydium, solquest } = programs(admin);
  console.log("Admin:", admin.publicKey.toBase58(), (await connection.getBalance(admin.publicKey)) / 1e9, "SOL");

  const [mintA, mintB] = await createMintPair(admin);
  console.log("USDe (A):", mintA.toBase58());
  console.log("USDC (B):", mintB.toBase58());
  await mintTokens(admin, mintA, admin.publicKey, 1_000_000);
  await mintTokens(admin, mintB, admin.publicKey, 1_000_000);

  const pool = await createPool(raydium, admin, mintA, mintB, 20_000);
  console.log("Raydium pool:", pool.toBase58());

  const client = new VaultClient(vault, raydium, mintA, mintB);
  await send([await client.createVault(admin.publicKey, pool)], [admin]);
  console.log("Vault:", client.addr.vault.toBase58());

  // The SolQuest config is a single PDA, so it can only be created once per deployment
  const [configPda] = PublicKey.findProgramAddressSync([Buffer.from("solquest-config")], solquest.programId);
  const existing = await (solquest.account as any).programConfig.fetchNullable(configPda);
  let rewardMint: PublicKey = existing?.rewardMint;
  if (!existing) {
    const [mintAuthority] = PublicKey.findProgramAddressSync([Buffer.from("mint-authority")], solquest.programId);
    rewardMint = await createMint(admin, mintAuthority);
    await send(
      [
        await solquest.methods
          .initializeConfig(new BN(10 * UNIT))
          .accountsPartial({ config: configPda, rewardMint, mintAuthority, admin: admin.publicKey, systemProgram: SystemProgram.programId })
          .instruction(),
      ],
      [admin],
    );
  }
  console.log("QUEST mint:", rewardMint.toBase58());

  const local = /127\.0\.0\.1|localhost/.test(RPC_URL);
  const config = {
    cluster: local ? "localnet" : "devnet",
    rpcUrl: local ? RPC_URL : "https://api.devnet.solana.com",
    mintA: mintA.toBase58(),
    mintB: mintB.toBase58(),
    pool: pool.toBase58(),
    rewardMint: rewardMint.toBase58(),
  };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + "\n");
  console.log("Saved", CONFIG_PATH);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
