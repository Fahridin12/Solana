import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import BN from "bn.js";
import { expect } from "chai";
import { fetchPool } from "../app/src/lib/raydium";
import { UNIT, VaultClient } from "../app/src/lib/vault";
import { connection, createMintPair, createPool, loadKeypair, mintTokens, programs, send } from "../scripts/common";
import { closePosition, collectFees, openPosition, traderRoundTrip, vaultSwap } from "../scripts/scenario";

const tokens = (n: number) => new BN(Math.round(n * UNIT));
const balance = async (mint: PublicKey, owner: PublicKey) =>
  Number((await getAccount(connection, getAssociatedTokenAddressSync(mint, owner))).amount) / UNIT;

async function expectError(action: Promise<unknown>, code: string) {
  let error: any;
  try {
    await action;
  } catch (e) {
    error = e;
  }
  expect(error, `expected ${code}`).to.exist;
  expect(`${error} ${(error.logs ?? error.transactionLogs ?? []).join("\n")}`).to.include(code);
}

describe("Liquidity Vault on real Raydium CLMM (weeks 8-15)", () => {
  const admin = loadKeypair();
  const alice = Keypair.generate();
  const bob = Keypair.generate();
  const trader = Keypair.generate();
  const { vault: program, raydium } = programs(admin);
  let mintA: PublicKey, mintB: PublicKey, pool: PublicKey;
  let client: VaultClient;

  before(async () => {
    await send(
      [alice, bob, trader].map((k) =>
        SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: LAMPORTS_PER_SOL }),
      ),
      [admin],
    );
    [mintA, mintB] = await createMintPair(admin);
    for (const [owner, amount] of [[admin, 100_000], [alice, 10_000], [bob, 10_000], [trader, 100_000]] as const) {
      await mintTokens(admin, mintA, owner.publicKey, amount);
      await mintTokens(admin, mintB, owner.publicKey, amount);
    }
    pool = await createPool(raydium, admin, mintA, mintB, 20_000);
    client = new VaultClient(program, raydium, mintA, mintB);
  });

  it("week 8: creates the vault, only the PDA can mint shares", async () => {
    await send([await client.createVault(admin.publicKey, pool)], [admin]);
    const state = await client.state();
    expect(state.admin.equals(admin.publicKey)).to.equal(true);
    expect(state.poolState.equals(pool)).to.equal(true);
    const mint = await connection.getParsedAccountInfo(client.addr.shareMint);
    const info = (mint.value!.data as any).parsed.info;
    expect(info.mintAuthority).to.equal(client.addr.authority.toBase58());
    expect(info.freezeAuthority).to.equal(null);
  });

  it("week 8: users open their cards", async () => {
    await send([await client.openCard(alice.publicKey)], [alice]);
    await send([await client.openCard(bob.publicKey)], [bob]);
    expect((await client.card(alice.publicKey)).shares.toNumber()).to.equal(0);
  });

  it("week 9: rejects a zero deposit", async () => {
    await expectError(client.deposit(alice.publicKey, new BN(0)).then((ix) => send(ix, [alice])), "ZeroDepositAmount");
  });

  it("week 9: the first deposit gives shares 1:1", async () => {
    await send(await client.deposit(alice.publicKey, tokens(1000)), [alice]);
    expect(await balance(client.addr.shareMint, alice.publicKey)).to.equal(1000);
    expect((await client.state()).totalVaultTokens.toNumber()).to.equal(1000 * UNIT);
  });

  it("security: an outsider cannot swap vault funds", async () => {
    const p = await fetchPool(raydium, pool);
    await expectError(
      client.swap(alice.publicKey, p, tokens(10), new BN(1), true).then((ix) => send(ix, [alice])),
      "Unauthorized",
    );
  });

  it("security: even the admin cannot use a pool other than the vault's", async () => {
    const [otherA, otherB] = await createMintPair(admin);
    await mintTokens(admin, otherA, admin.publicKey, 1000);
    await mintTokens(admin, otherB, admin.publicKey, 1000);
    const other = await fetchPool(raydium, await createPool(raydium, admin, otherA, otherB, 100));
    await expectError(
      client.swap(admin.publicKey, other, tokens(10), new BN(1), true).then((ix) => send(ix, [admin])),
      "InvalidPool",
    );
  });

  it("week 12: slippage protection stops a bad swap", async () => {
    const p = await fetchPool(raydium, pool);
    // 500 in, at least 500 out is impossible because of the fee
    await expectError(
      client.swap(admin.publicKey, p, tokens(500), tokens(500), true).then((ix) => send(ix, [admin])),
      "TooLittleOutputReceived",
    );
    await expectError(
      client.swap(admin.publicKey, p, tokens(500), new BN(0), true).then((ix) => send(ix, [admin])),
      "ZeroSwapAmount",
    );
  });

  it("week 12: swaps half of the vault through Raydium", async () => {
    await vaultSwap(client, admin, pool, tokens(500), true);
    const state = await client.state();
    expect(state.totalVaultTokens.toNumber()).to.equal(500 * UNIT);
    expect(state.totalVaultTokensB.toNumber() / UNIT).to.be.within(490, 499.9);
    expect(Number((await getAccount(connection, client.addr.vaultTokenB)).amount)).to.equal(
      state.totalVaultTokensB.toNumber(),
    );
  });

  it("week 9: no deposits while the vault holds Token B", async () => {
    await expectError(client.deposit(bob.publicKey, tokens(1)).then((ix) => send(ix, [bob])), "VaultHoldsTokenB");
  });

  it("week 13: opens a CLMM position and locks the vault", async () => {
    await openPosition(client, admin, pool);
    const state = await client.state();
    expect(state.inClmmPosition).to.equal(true);
    expect(state.positionAmountA.toNumber() / UNIT).to.be.greaterThan(400);
    const position = await client.position(state.positionNftMint);
    expect(position.liquidity.gtn(0)).to.equal(true);
    expect(await connection.getBalance(client.addr.authority)).to.equal(0); // unused rent returned
    await expectError(client.withdraw(alice.publicKey, tokens(1)).then((ix) => send(ix, [alice])), "VaultLockedInPosition");
    await expectError(client.deposit(bob.publicKey, tokens(1)).then((ix) => send(ix, [bob])), "VaultLockedInPosition");
  });

  it("week 13: earns real fees from an outside trader", async () => {
    await traderRoundTrip(raydium, trader, pool, 3000 * UNIT);
    await collectFees(client, admin, pool);
    const state = await client.state();
    expect(state.totalFeesEarned.toNumber()).to.be.greaterThan(0);
    expect(state.totalFeesEarnedB.toNumber()).to.be.greaterThan(0);
    console.log(`      fees: ${state.totalFeesEarned / UNIT} A, ${state.totalFeesEarnedB / UNIT} B`);
  });

  it("week 13: closes the position and unlocks the vault", async () => {
    await closePosition(client, admin, pool);
    const state = await client.state();
    expect(state.inClmmPosition).to.equal(false);
    expect(state.totalVaultTokens.toNumber()).to.equal(Number((await getAccount(connection, client.addr.vaultTokenA)).amount));
    expect(state.totalVaultTokensB.toNumber()).to.equal(Number((await getAccount(connection, client.addr.vaultTokenB)).amount));
    expect(await connection.getBalance(client.addr.authority)).to.equal(0);
  });

  it("week 10: withdraws a proportional part of both tokens", async () => {
    const before = await client.state();
    const [a0, b0] = [await balance(mintA, alice.publicKey), await balance(mintB, alice.publicKey)];
    await send(await client.withdraw(alice.publicKey, tokens(400)), [alice]);
    expect((await balance(mintA, alice.publicKey)) - a0).to.be.closeTo((before.totalVaultTokens / UNIT) * 0.4, 0.00001);
    expect((await balance(mintB, alice.publicKey)) - b0).to.be.closeTo((before.totalVaultTokensB / UNIT) * 0.4, 0.00001);
    expect(await balance(client.addr.shareMint, alice.publicKey)).to.equal(600);
  });

  it("week 9: after swapping B back a new user deposits at the current share price", async () => {
    await vaultSwap(client, admin, pool, (await client.state()).totalVaultTokensB, false);
    const before = await client.state();
    expect(before.totalVaultTokensB.toNumber()).to.equal(0);
    await send(await client.deposit(bob.publicKey, tokens(100)), [bob]);
    const expected = Math.floor((100 * UNIT * before.totalShares) / before.totalVaultTokens) / UNIT;
    expect(await balance(client.addr.shareMint, bob.publicKey)).to.be.closeTo(expected, 0.00001);
  });

  it("week 10: cannot withdraw more shares than owned; everyone can leave", async () => {
    await expectError(client.withdraw(bob.publicKey, tokens(1000)).then((ix) => send(ix, [bob])), "InsufficientShares");
    for (const user of [alice, bob]) {
      const shares = await balance(client.addr.shareMint, user.publicKey);
      await send(await client.withdraw(user.publicKey, tokens(shares)), [user]);
    }
    const state = await client.state();
    expect([state.totalShares.toNumber(), state.totalVaultTokens.toNumber()]).to.deep.equal([0, 0]);
  });

  it("security: only the admin can hand over the admin role", async () => {
    await expectError(
      client.transferAdmin(alice.publicKey, alice.publicKey).then((ix) => send([ix], [alice])),
      "Unauthorized",
    );
    await send([await client.transferAdmin(admin.publicKey, bob.publicKey)], [admin]);
    expect((await client.state()).admin.equals(bob.publicKey)).to.equal(true);
  });
});
