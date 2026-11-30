import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram, SYSVAR_RENT_PUBKEY } from "@solana/web3.js";
import { expect } from "chai";

describe("Liquidity Vault End-to-End Suite (Weeks 8-15)", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.LiquidityVault as Program<any>;
  const admin = (provider.wallet as any).payer as Keypair;

  const alice = Keypair.generate();
  const bob = Keypair.generate();

  let tokenAMint: PublicKey;
  let tokenBMint: PublicKey;
  let shareMintKeypair: Keypair;
  let vaultPda: PublicKey;
  let vaultAuthPda: PublicKey;
  let vaultTokenAKeypair: Keypair;
  let vaultTokenBKeypair: Keypair;

  let aliceCardPda: PublicKey;
  let bobCardPda: PublicKey;

  let aliceTokenA: PublicKey;
  let aliceShareAccount: PublicKey;
  let bobTokenA: PublicKey;
  let bobShareAccount: PublicKey;

  // Pool simulation accounts
  let poolTokenAVault: Keypair;
  let poolTokenBVault: Keypair;
  let poolFeeVaultA: Keypair;
  let positionNftMint: Keypair;

  before(async () => {
    // Airdrop SOL to test users
    const airdropAlice = await provider.connection.requestAirdrop(alice.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);
    const airdropBob = await provider.connection.requestAirdrop(bob.publicKey, 2 * anchor.web3.LAMPORTS_PER_SOL);
    await provider.connection.confirmTransaction(airdropAlice);
    await provider.connection.confirmTransaction(airdropBob);

    // Create Token A (e.g. USDe / SOL) and Token B (e.g. USDC)
    tokenAMint = await createMint(provider.connection, admin, admin.publicKey, null, 6);
    tokenBMint = await createMint(provider.connection, admin, admin.publicKey, null, 6);

    // Derive Vault PDA & Vault Authority PDA
    [vaultPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("liquidity-vault"), tokenAMint.toBuffer(), tokenBMint.toBuffer()],
      program.programId
    );

    [vaultAuthPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("vault-authority"), vaultPda.toBuffer()],
      program.programId
    );

    [aliceCardPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("user-card"), vaultPda.toBuffer(), alice.publicKey.toBuffer()],
      program.programId
    );

    [bobCardPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("user-card"), vaultPda.toBuffer(), bob.publicKey.toBuffer()],
      program.programId
    );

    shareMintKeypair = Keypair.generate();
    vaultTokenAKeypair = Keypair.generate();
    vaultTokenBKeypair = Keypair.generate();
    poolTokenAVault = Keypair.generate();
    poolTokenBVault = Keypair.generate();
    poolFeeVaultA = Keypair.generate();
    positionNftMint = Keypair.generate();

    // Setup user Token A accounts and mint initial test balances
    const aliceAta = await getOrCreateAssociatedTokenAccount(provider.connection, alice, tokenAMint, alice.publicKey);
    aliceTokenA = aliceAta.address;
    await mintTo(provider.connection, admin, tokenAMint, aliceTokenA, admin, 100_000 * 10 ** 6);

    const bobAta = await getOrCreateAssociatedTokenAccount(provider.connection, bob, tokenAMint, bob.publicKey);
    bobTokenA = bobAta.address;
    await mintTo(provider.connection, admin, tokenAMint, bobTokenA, admin, 100_000 * 10 ** 6);

    console.log("Vault PDA:", vaultPda.toBase58());
    console.log("Vault Authority PDA:", vaultAuthPda.toBase58());
  });

  it("Week 8 (Каркас vault): Initializes Vault skeleton, share-token mint, and reserve vaults", async () => {
    await program.methods
      .createVault()
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        tokenAMint: tokenAMint,
        tokenBMint: tokenBMint,
        shareMint: shareMintKeypair.publicKey,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        vaultTokenB: vaultTokenBKeypair.publicKey,
        admin: admin.publicKey,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .signers([admin, shareMintKeypair, vaultTokenAKeypair, vaultTokenBKeypair])
      .rpc();

    const vaultAccount = await program.account.vaultState.fetch(vaultPda);
    expect(vaultAccount.admin.toBase58()).to.equal(admin.publicKey.toBase58());
    expect(vaultAccount.tokenAMint.toBase58()).to.equal(tokenAMint.toBase58());
    expect(vaultAccount.tokenBMint.toBase58()).to.equal(tokenBMint.toBase58());
    expect(vaultAccount.shareMint.toBase58()).to.equal(shareMintKeypair.publicKey.toBase58());
    expect(vaultAccount.totalVaultTokens.toNumber()).to.equal(0);
    expect(vaultAccount.totalShares.toNumber()).to.equal(0);
  });

  it("Week 8 (Карточка пользователя): Alice & Bob open their User Cards", async () => {
    // Alice opens position card
    await program.methods
      .openPosition()
      .accounts({
        userCard: aliceCardPda,
        vault: vaultPda,
        user: alice.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([alice])
      .rpc();

    const card = await program.account.userCard.fetch(aliceCardPda);
    expect(card.user.toBase58()).to.equal(alice.publicKey.toBase58());
    expect(card.depositedAmount.toNumber()).to.equal(0);
    expect(card.shares.toNumber()).to.equal(0);

    // Bob opens position card
    await program.methods
      .openPosition()
      .accounts({
        userCard: bobCardPda,
        vault: vaultPda,
        user: bob.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([bob])
      .rpc();
  });

  it("Week 9 (Депозит и share-токены): Alice makes first deposit and receives 1:1 share-tokens", async () => {
    const aliceShareAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      alice,
      shareMintKeypair.publicKey,
      alice.publicKey
    );
    aliceShareAccount = aliceShareAta.address;

    const depositAmount = new anchor.BN(1_000 * 10 ** 6); // 1,000 tokens

    await program.methods
      .deposit(depositAmount)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        userCard: aliceCardPda,
        userTokenA: aliceTokenA,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        shareMint: shareMintKeypair.publicKey,
        userShareAccount: aliceShareAccount,
        user: alice.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([alice])
      .rpc();

    const vault = await program.account.vaultState.fetch(vaultPda);
    expect(vault.totalVaultTokens.toNumber()).to.equal(1_000 * 10 ** 6);
    expect(vault.totalShares.toNumber()).to.equal(1_000 * 10 ** 6);

    const shareBal = await getAccount(provider.connection, aliceShareAccount);
    expect(Number(shareBal.amount)).to.equal(1_000 * 10 ** 6);

    const card = await program.account.userCard.fetch(aliceCardPda);
    expect(card.shares.toNumber()).to.equal(1_000 * 10 ** 6);
    expect(card.depositedAmount.toNumber()).to.equal(1_000 * 10 ** 6);
  });

  it("Week 9: Prohibits zero deposit", async () => {
    try {
      await program.methods
        .deposit(new anchor.BN(0))
        .accounts({
          vault: vaultPda,
          vaultAuthority: vaultAuthPda,
          userCard: aliceCardPda,
          userTokenA: aliceTokenA,
          vaultTokenA: vaultTokenAKeypair.publicKey,
          shareMint: shareMintKeypair.publicKey,
          userShareAccount: aliceShareAccount,
          user: alice.publicKey,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([alice])
        .rpc();
      expect.fail("Should have failed with ZeroDepositAmount");
    } catch (err: any) {
      expect(err.toString()).to.include("Deposit amount must be greater than zero");
    }
  });

  it("Week 13 (Позиция в CLMM-пуле и доход): Vault opens position, earns fees, increasing share value", async () => {
    // Open CLMM position
    await program.methods
      .openClmmPosition(-100, 100, new anchor.BN(0), new anchor.BN(0))
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        vaultTokenB: vaultTokenBKeypair.publicKey,
        poolTokenAVault: poolTokenAVault.publicKey,
        poolTokenBVault: poolTokenBVault.publicKey,
        positionNftMint: positionNftMint.publicKey,
        admin: admin.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([admin])
      .rpc();

    let vault = await program.account.vaultState.fetch(vaultPda);
    expect(vault.inClmmPosition).to.be.true;

    // Simulate 100 tokens earned in trading fees
    const feeEarned = new anchor.BN(100 * 10 ** 6);
    await program.methods
      .collectFees(feeEarned)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        poolFeeVaultA: poolFeeVaultA.publicKey,
        admin: admin.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([admin])
      .rpc();

    vault = await program.account.vaultState.fetch(vaultPda);
    // Total vault tokens is now 1,100! (1,000 deposited + 100 fees)
    expect(vault.totalVaultTokens.toNumber()).to.equal(1_100 * 10 ** 6);
    // Total shares is still 1,000! Share price is now 1.10 Token A per share!
    expect(vault.totalShares.toNumber()).to.equal(1_000 * 10 ** 6);

    // Close position
    await program.methods
      .closeClmmPosition(new anchor.BN(0), new anchor.BN(0), new anchor.BN(0), new anchor.BN(0))
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        vaultTokenB: vaultTokenBKeypair.publicKey,
        poolTokenAVault: poolTokenAVault.publicKey,
        poolTokenBVault: poolTokenBVault.publicKey,
        admin: admin.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([admin])
      .rpc();

    vault = await program.account.vaultState.fetch(vaultPda);
    expect(vault.inClmmPosition).to.be.false;
  });

  it("Week 9: Bob deposits 110 tokens and receives exactly 100 shares (fair pricing)", async () => {
    const bobShareAta = await getOrCreateAssociatedTokenAccount(
      provider.connection,
      bob,
      shareMintKeypair.publicKey,
      bob.publicKey
    );
    bobShareAccount = bobShareAta.address;

    // Bob deposits 110 tokens:
    // Expected shares: (110 * 1000 shares) / 1100 tokens in vault = 100 shares!
    const depositAmount = new anchor.BN(110 * 10 ** 6);

    await program.methods
      .deposit(depositAmount)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        userCard: bobCardPda,
        userTokenA: bobTokenA,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        shareMint: shareMintKeypair.publicKey,
        userShareAccount: bobShareAccount,
        user: bob.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([bob])
      .rpc();

    const bobShareBal = await getAccount(provider.connection, bobShareAccount);
    expect(Number(bobShareBal.amount)).to.equal(100 * 10 ** 6);
  });

  it("Week 10 (CPI и вывод из vault): Alice withdraws her 1,000 shares and receives her deposit + yield", async () => {
    // Total vault tokens = 1,210. Total shares = 1,100.
    // Alice's 1,000 shares are worth: (1,000 * 1,210) / 1,100 = 1,100 tokens! (+100 profit!)
    const withdrawShares = new anchor.BN(1_000 * 10 ** 6);

    await program.methods
      .withdraw(withdrawShares)
      .accounts({
        vault: vaultPda,
        vaultAuthority: vaultAuthPda,
        userCard: aliceCardPda,
        userTokenA: aliceTokenA,
        vaultTokenA: vaultTokenAKeypair.publicKey,
        shareMint: shareMintKeypair.publicKey,
        userShareAccount: aliceShareAccount,
        user: alice.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([alice])
      .rpc();

    const aliceShareBal = await getAccount(provider.connection, aliceShareAccount);
    expect(Number(aliceShareBal.amount)).to.equal(0); // Shares burned!

    const vault = await program.account.vaultState.fetch(vaultPda);
    expect(vault.totalShares.toNumber()).to.equal(100 * 10 ** 6); // Only Bob's 100 shares remain
    expect(vault.totalVaultTokens.toNumber()).to.equal(110 * 10 ** 6); // Exactly Bob's 110 tokens remain
  });
});
