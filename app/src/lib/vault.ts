// Client for the Liquidity Vault program. Used by the site, the scripts and the tests.
import { Program } from "@anchor-lang/core";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { ComputeBudgetProgram, PublicKey, SYSVAR_RENT_PUBKEY, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import {
  MEMO_PROGRAM_ID,
  Pool,
  amountsForLiquidity,
  chooseBase,
  nftAccountAddress,
  personalPositionAddress,
  swapTickArrays,
  tickArrayAddress,
  tickArrayStart,
} from "./raydium";

export const DECIMALS = 6;
export const UNIT = 10 ** DECIMALS;
/** Position width: 600 ticks each side is about ±6% */
export const RANGE_TICKS = 600;

const seed = (s: string) => new TextEncoder().encode(s);

export function vaultAddresses(programId: PublicKey, mintA: PublicKey, mintB: PublicKey) {
  const find = (...s: Uint8Array[]) => PublicKey.findProgramAddressSync(s, programId)[0];
  const vault = find(seed("liquidity-vault"), mintA.toBytes(), mintB.toBytes());
  const authority = find(seed("vault-authority"), vault.toBytes());
  return {
    vault,
    authority,
    shareMint: find(seed("share-mint"), vault.toBytes()),
    vaultTokenA: getAssociatedTokenAddressSync(mintA, authority, true),
    vaultTokenB: getAssociatedTokenAddressSync(mintB, authority, true),
  };
}

export const userCardAddress = (programId: PublicKey, vault: PublicKey, user: PublicKey) =>
  PublicKey.findProgramAddressSync([seed("user-card"), vault.toBytes(), user.toBytes()], programId)[0];

const computeLimit = () => ComputeBudgetProgram.setComputeUnitLimit({ units: 600_000 });

export class VaultClient {
  readonly addr: ReturnType<typeof vaultAddresses>;

  constructor(
    readonly program: Program<any>,
    readonly raydium: Program<any>,
    readonly mintA: PublicKey,
    readonly mintB: PublicKey,
  ) {
    this.addr = vaultAddresses(program.programId, mintA, mintB);
  }

  state(): Promise<any> {
    return (this.program.account as any).vaultState.fetch(this.addr.vault);
  }

  position(nftMint: PublicKey): Promise<any> {
    return (this.raydium.account as any).personalPositionState.fetch(
      personalPositionAddress(this.raydium.programId, nftMint),
    );
  }

  card(user: PublicKey): Promise<any> {
    return (this.program.account as any).userCard.fetchNullable(
      userCardAddress(this.program.programId, this.addr.vault, user),
    );
  }

  createVault(admin: PublicKey, pool: PublicKey) {
    return this.program.methods
      .createVault()
      .accountsPartial({
        vault: this.addr.vault,
        vaultAuthority: this.addr.authority,
        tokenAMint: this.mintA,
        tokenBMint: this.mintB,
        poolState: pool,
        shareMint: this.addr.shareMint,
        vaultTokenA: this.addr.vaultTokenA,
        vaultTokenB: this.addr.vaultTokenB,
        admin,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
      })
      .instruction();
  }

  openCard(user: PublicKey) {
    return this.program.methods
      .openPosition()
      .accountsPartial({
        userCard: userCardAddress(this.program.programId, this.addr.vault, user),
        vault: this.addr.vault,
        user,
        systemProgram: SystemProgram.programId,
      })
      .instruction();
  }

  private userAccounts(user: PublicKey) {
    return {
      vault: this.addr.vault,
      vaultAuthority: this.addr.authority,
      userCard: userCardAddress(this.program.programId, this.addr.vault, user),
      userTokenA: getAssociatedTokenAddressSync(this.mintA, user),
      vaultTokenA: this.addr.vaultTokenA,
      shareMint: this.addr.shareMint,
      userShareAccount: getAssociatedTokenAddressSync(this.addr.shareMint, user),
      user,
      tokenProgram: TOKEN_PROGRAM_ID,
    };
  }

  private ensureAta(user: PublicKey, mint: PublicKey) {
    return createAssociatedTokenAccountIdempotentInstruction(user, getAssociatedTokenAddressSync(mint, user), user, mint);
  }

  async deposit(user: PublicKey, amount: BN): Promise<TransactionInstruction[]> {
    return [
      this.ensureAta(user, this.addr.shareMint),
      await this.program.methods.deposit(amount).accountsPartial(this.userAccounts(user)).instruction(),
    ];
  }

  async withdraw(user: PublicKey, shares: BN): Promise<TransactionInstruction[]> {
    return [
      this.ensureAta(user, this.mintA),
      this.ensureAta(user, this.mintB),
      await this.program.methods
        .withdraw(shares)
        .accountsPartial({
          ...this.userAccounts(user),
          userTokenB: getAssociatedTokenAddressSync(this.mintB, user),
          vaultTokenB: this.addr.vaultTokenB,
        })
        .instruction(),
    ];
  }

  private adminAccounts(admin: PublicKey, pool: Pool) {
    return {
      vault: this.addr.vault,
      vaultAuthority: this.addr.authority,
      vaultTokenA: this.addr.vaultTokenA,
      vaultTokenB: this.addr.vaultTokenB,
      tokenAMint: this.mintA,
      tokenBMint: this.mintB,
      poolState: pool.address,
      poolVaultA: pool.vaultA,
      poolVaultB: pool.vaultB,
      admin,
      raydiumProgram: this.raydium.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
      tokenProgram2022: TOKEN_2022_PROGRAM_ID,
    };
  }

  async swap(admin: PublicKey, pool: Pool, amountIn: BN, minOut: BN, aToB: boolean): Promise<TransactionInstruction[]> {
    return [
      computeLimit(),
      await this.program.methods
        .swapTokens(amountIn, minOut, aToB)
        .accountsPartial({
          ...this.adminAccounts(admin, pool),
          ammConfig: pool.ammConfig,
          observationState: pool.observation,
          memoProgram: MEMO_PROGRAM_ID,
        })
        .remainingAccounts(
          await swapTickArrays(this.program.provider.connection, this.raydium.programId, pool, aToB),
        )
        .instruction(),
    ];
  }

  private positionAccounts(pool: Pool, nftMint: PublicKey, tickLower: number, tickUpper: number) {
    const array = (tick: number) =>
      tickArrayAddress(this.raydium.programId, pool.address, tickArrayStart(tick, pool.tickSpacing));
    return {
      tickArrayLower: array(tickLower),
      tickArrayUpper: array(tickUpper),
      positionNftAccount: nftAccountAddress(nftMint, this.addr.authority),
      personalPosition: personalPositionAddress(this.raydium.programId, nftMint),
    };
  }

  /** Place both reserves around the current price. The NFT mint keypair must also sign. */
  async openPosition(admin: PublicKey, pool: Pool, nftMint: PublicKey, maxA: BN, maxB: BN) {
    const center = Math.round(pool.tickCurrent / pool.tickSpacing) * pool.tickSpacing;
    const tickLower = center - RANGE_TICKS;
    const tickUpper = center + RANGE_TICKS;
    const { baseA } = chooseBase(pool, tickLower, tickUpper, maxA.toNumber(), maxB.toNumber());
    const instructions = [
      computeLimit(),
      await this.program.methods
        .openClmmPosition(tickLower, tickUpper, maxA, maxB, baseA)
        .accountsPartial({
          ...this.adminAccounts(admin, pool),
          ...this.positionAccounts(pool, nftMint, tickLower, tickUpper),
          positionNftMint: nftMint,
          rent: SYSVAR_RENT_PUBKEY,
          systemProgram: SystemProgram.programId,
          associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ];
    return { instructions, tickLower, tickUpper };
  }

  async collectFees(admin: PublicKey, pool: Pool, state: any): Promise<TransactionInstruction[]> {
    return [
      computeLimit(),
      await this.program.methods
        .collectFees()
        .accountsPartial({
          ...this.adminAccounts(admin, pool),
          ...this.positionAccounts(pool, state.positionNftMint, state.tickLower, state.tickUpper),
          memoProgram: MEMO_PROGRAM_ID,
        })
        .instruction(),
    ];
  }

  /** `slippage` is a fraction: 0.01 means at least 99% of the expected amounts. */
  async closePosition(admin: PublicKey, pool: Pool, state: any, slippage: number): Promise<TransactionInstruction[]> {
    const position = await this.position(state.positionNftMint);
    const expected = amountsForLiquidity(
      Number(position.liquidity.toString()),
      pool.sqrtPrice,
      state.tickLower,
      state.tickUpper,
    );
    const min = (n: number) => new BN(Math.max(0, Math.floor(n * (1 - slippage)) - 1));
    return [
      computeLimit(),
      await this.program.methods
        .closeClmmPosition(min(expected.a), min(expected.b))
        .accountsPartial({
          ...this.adminAccounts(admin, pool),
          ...this.positionAccounts(pool, state.positionNftMint, state.tickLower, state.tickUpper),
          positionNftMint: state.positionNftMint,
          systemProgram: SystemProgram.programId,
          memoProgram: MEMO_PROGRAM_ID,
        })
        .instruction(),
    ];
  }

  transferAdmin(admin: PublicKey, newAdmin: PublicKey) {
    return this.program.methods.transferAdmin(newAdmin).accountsPartial({ vault: this.addr.vault, admin }).instruction();
  }
}
