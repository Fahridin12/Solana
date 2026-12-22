// Shared by the scripts and the tests: connection, keys, programs, pool creation.
import * as anchor from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
  MINT_SIZE,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SYSVAR_RENT_PUBKEY,
  Signer,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import BN from "bn.js";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import raydiumIdl from "../app/src/idl/raydium_clmm.json";
import safeDealIdl from "../app/src/idl/safe_deal.json";
import solquestIdl from "../app/src/idl/solquest.json";
import vaultIdl from "../app/src/idl/liquidity_vault.json";
import {
  nftAccountAddress,
  personalPositionAddress,
  poolAddresses,
  tickArrayAddress,
  tickArrayStart,
} from "../app/src/lib/raydium";
import { UNIT } from "../app/src/lib/vault";

/** Raydium devnet fee tier: 0.25% fee, tick spacing 60 */
export const AMM_CONFIG = new PublicKey("CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu");
export const TICK_SPACING = 60;
export const CONFIG_PATH = path.join(__dirname, "..", "app", "src", "config.json");

export const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
export const connection = new Connection(RPC_URL, "confirmed");

export function loadKeypair(file = process.env.KEYPAIR ?? path.join(os.homedir(), ".config/solana/id.json")): Keypair {
  if (!fs.existsSync(file)) throw new Error(`Keypair not found: ${file}. Set KEYPAIR=/path/to/key.json`);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

export function programs(payer: Keypair) {
  const wallet = {
    publicKey: payer.publicKey,
    signTransaction: async (tx: any) => (tx.partialSign(payer), tx),
    signAllTransactions: async (txs: any[]) => (txs.forEach((t) => t.partialSign(payer)), txs),
  };
  const provider = new anchor.AnchorProvider(connection, wallet as any, { commitment: "confirmed" });
  return {
    vault: new anchor.Program<any>(vaultIdl as any, provider),
    raydium: new anchor.Program<any>(raydiumIdl as any, provider),
    safeDeal: new anchor.Program<any>(safeDealIdl as any, provider),
    solquest: new anchor.Program<any>(solquestIdl as any, provider),
  };
}

export async function send(instructions: TransactionInstruction[], signers: Signer[]): Promise<string> {
  // A small random priority fee: helps on a busy devnet and keeps repeated actions distinct
  const fee = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000 + Math.floor(Math.random() * 10_000) });
  return sendAndConfirmTransaction(connection, new Transaction().add(fee, ...instructions), signers, {
    commitment: "confirmed",
  });
}

export async function createMint(payer: Keypair, authority: PublicKey, mint = Keypair.generate()): Promise<PublicKey> {
  await send(
    [
      SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: mint.publicKey,
        lamports: await getMinimumBalanceForRentExemptMint(connection),
        space: MINT_SIZE,
        programId: TOKEN_PROGRAM_ID,
      }),
      createInitializeMint2Instruction(mint.publicKey, 6, authority, null),
    ],
    [payer, mint],
  );
  return mint.publicKey;
}

/** Raydium requires mint A < mint B, so generate the keys first and sort them. */
export async function createMintPair(payer: Keypair): Promise<[PublicKey, PublicKey]> {
  const pair = [Keypair.generate(), Keypair.generate()].sort((x, y) =>
    Buffer.compare(x.publicKey.toBuffer(), y.publicKey.toBuffer()),
  );
  return [
    await createMint(payer, payer.publicKey, pair[0]),
    await createMint(payer, payer.publicKey, pair[1]),
  ];
}

/** Mint test tokens. `payer` must be the mint authority. */
export async function mintTokens(payer: Keypair, mint: PublicKey, owner: PublicKey, tokens: number) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  await send(
    [
      createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, owner, mint),
      createMintToInstruction(mint, ata, payer.publicKey, BigInt(Math.round(tokens * UNIT))),
    ],
    [payer],
  );
  return ata;
}

/** Create a pool at price 1 with a wide base position owned by `payer`. */
export async function createPool(
  raydium: anchor.Program<any>,
  payer: Keypair,
  mintA: PublicKey,
  mintB: PublicKey,
  baseTokens: number,
): Promise<PublicKey> {
  const id = raydium.programId;
  const a = poolAddresses(id, AMM_CONFIG, mintA, mintB);
  const create = await raydium.methods
    .createPool(new BN(1).shln(64), new BN(0))
    .accountsPartial({
      poolCreator: payer.publicKey,
      ammConfig: AMM_CONFIG,
      poolState: a.pool,
      tokenMint0: mintA,
      tokenMint1: mintB,
      tokenVault0: a.vaultA,
      tokenVault1: a.vaultB,
      observationState: a.observation,
      tickArrayBitmap: a.bitmap,
      tokenProgram0: TOKEN_PROGRAM_ID,
      tokenProgram1: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
      rent: SYSVAR_RENT_PUBKEY,
    })
    .instruction();
  await send([ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }), create], [payer]);

  const nft = Keypair.generate();
  const [lower, upper] = [-3000, 3000];
  const [startLower, startUpper] = [tickArrayStart(lower, TICK_SPACING), tickArrayStart(upper, TICK_SPACING)];
  const open = await raydium.methods
    .openPositionWithToken22Nft(
      lower,
      upper,
      startLower,
      startUpper,
      new BN(0),
      new BN(baseTokens * UNIT),
      new BN(baseTokens * UNIT * 1.01),
      false,
      true,
    )
    .accountsPartial({
      payer: payer.publicKey,
      positionNftOwner: payer.publicKey,
      positionNftMint: nft.publicKey,
      positionNftAccount: nftAccountAddress(nft.publicKey, payer.publicKey),
      poolState: a.pool,
      protocolPosition: a.pool,
      tickArrayLower: tickArrayAddress(id, a.pool, startLower),
      tickArrayUpper: tickArrayAddress(id, a.pool, startUpper),
      personalPosition: personalPositionAddress(id, nft.publicKey),
      tokenAccount0: getAssociatedTokenAddressSync(mintA, payer.publicKey),
      tokenAccount1: getAssociatedTokenAddressSync(mintB, payer.publicKey),
      tokenVault0: a.vaultA,
      tokenVault1: a.vaultB,
      rent: SYSVAR_RENT_PUBKEY,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
      vault0Mint: mintA,
      vault1Mint: mintB,
    })
    .instruction();
  await send([ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 }), open], [payer, nft]);
  return a.pool;
}
