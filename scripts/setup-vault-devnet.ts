import * as anchor from "@coral-xyz/anchor";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { Connection, Keypair, PublicKey, clusterApiUrl, LAMPORTS_PER_SOL } from "@solana/web3.js";
import * as fs from "fs";
import * as path from "path";

const VAULT_PROGRAM_ID = new PublicKey("LVLt111111111111111111111111111111111111111");

async function main() {
  console.log("=================================================");
  console.log("   Liquidity Vault Devnet Setup (Weeks 8-15)    ");
  console.log("=================================================");

  const connection = new Connection(clusterApiUrl("devnet"), "confirmed");

  // Load or generate admin keypair
  const homeDir = process.env.HOME || process.env.USERPROFILE || "";
  const keypairPath = path.join(homeDir, ".config", "solana", "id.json");

  let admin: Keypair;
  if (fs.existsSync(keypairPath)) {
    const secretKey = Uint8Array.from(JSON.parse(fs.readFileSync(keypairPath, "utf-8")));
    admin = Keypair.fromSecretKey(secretKey);
    console.log("Loaded existing keypair from:", keypairPath);
  } else {
    admin = Keypair.generate();
    console.log("Generated new deployer keypair:", admin.publicKey.toBase58());
  }

  console.log("Admin Pubkey:", admin.publicKey.toBase58());

  // Check SOL balance
  const balance = await connection.getBalance(admin.publicKey);
  console.log(`Current Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < LAMPORTS_PER_SOL) {
    console.log("Requesting 1 SOL Devnet Airdrop...");
    try {
      const sig = await connection.requestAirdrop(admin.publicKey, LAMPORTS_PER_SOL);
      await connection.confirmTransaction(sig);
      console.log("Airdrop confirmed! Tx:", sig);
    } catch {
      console.warn("Airdrop rate limit reached. Proceeding with existing balance.");
    }
  }

  // Create test Token A and Token B (Week 11)
  console.log("\n[1/3] Creating Test Token A (USDe) & Token B (USDC) on Devnet...");
  const tokenAMint = await createMint(connection, admin, admin.publicKey, null, 6);
  const tokenBMint = await createMint(connection, admin, admin.publicKey, null, 6);
  console.log("Token A Mint (USDe):", tokenAMint.toBase58());
  console.log("Token B Mint (USDC):", tokenBMint.toBase58());

  // Derive Vault PDAs (Week 8)
  console.log("\n[2/3] Deriving Vault and Authority PDAs...");
  const [vaultPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("liquidity-vault"), tokenAMint.toBuffer(), tokenBMint.toBuffer()],
    VAULT_PROGRAM_ID
  );
  const [vaultAuthPda] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault-authority"), vaultPda.toBuffer()],
    VAULT_PROGRAM_ID
  );
  console.log("Vault PDA:          ", vaultPda.toBase58());
  console.log("Vault Authority PDA:", vaultAuthPda.toBase58());

  // Mint initial test supply to admin
  const adminTokenAAta = await getOrCreateAssociatedTokenAccount(
    connection,
    admin,
    tokenAMint,
    admin.publicKey
  );
  await mintTo(connection, admin, tokenAMint, adminTokenAAta.address, admin, 10_000 * 10 ** 6);
  console.log("Minted 10,000 test USDe tokens to admin ATA:", adminTokenAAta.address.toBase58());

  // Export configuration artifact
  const configOutput = {
    network: "devnet",
    rpcUrl: "https://api.devnet.solana.com",
    programId: VAULT_PROGRAM_ID.toBase58(),
    vaultPda: vaultPda.toBase58(),
    vaultAuthPda: vaultAuthPda.toBase58(),
    tokenAMint: tokenAMint.toBase58(),
    tokenBMint: tokenBMint.toBase58(),
    tokenAName: "USDe Test Stablecoin",
    tokenBName: "USDC Test Stablecoin",
    shareSymbol: "vUSDe",
    decimals: 6,
    clmmPool: {
      dex: "Raydium CLMM",
      tickSpacing: 10,
      currentPrice: "1.000",
      targetRange: "[-100, +100] ticks (±1.00%)"
    },
    updatedAt: new Date().toISOString()
  };

  const outputPath = path.join(__dirname, "..", "vault-devnet-config.json");
  fs.writeFileSync(outputPath, JSON.stringify(configOutput, null, 2));
  console.log(`\n[3/3] Vault deployment configuration saved to: ${outputPath}`);

  // Copy to app/src/vaultConfig.json
  const appConfigPath = path.join(__dirname, "..", "app", "src", "vaultConfig.json");
  fs.writeFileSync(appConfigPath, JSON.stringify(configOutput, null, 2));

  console.log("Setup complete! Everything is ready for Weeks 8-15.");
}

main().catch((err) => {
  console.error("Error running vault setup:", err);
  process.exit(1);
});
