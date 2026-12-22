// Safe Deal: every way an order can end, and who gets the money each time.
import { getAccount, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";
import { expect } from "chai";
import { NewOrder, Order, SafeDealClient } from "../app/src/lib/safeDeal";
import { UNIT } from "../app/src/lib/vault";
import { connection, createMint, loadKeypair, mintTokens, programs, send } from "../scripts/common";

describe("Safe Deal", () => {
  const admin = loadKeypair();
  const [seller, buyer, arbiter, stranger] = [0, 0, 0, 0].map(() => Keypair.generate());
  const DAY = 24 * 60 * 60;
  const PRICE = 100;
  const GUARANTEE = 20;
  let client: SafeDealClient;
  let nextId = 1;

  const balance = (mint: PublicKey, owner: Keypair) =>
    getAccount(connection, getAssociatedTokenAddressSync(mint, owner.publicKey), "confirmed")
      .then((a) => Number(a.amount) / UNIT)
      .catch(() => 0);
  /** [seller money, seller guarantee, buyer money, buyer guarantee] */
  const balances = () =>
    Promise.all([
      balance(client.priceMint, seller),
      balance(client.guaranteeMint, seller),
      balance(client.priceMint, buyer),
      balance(client.guaranteeMint, buyer),
    ]);
  const change = async (before: number[]) => (await balances()).map((v, i) => v - before[i]);

  const create = async (terms: Partial<NewOrder> = {}): Promise<Order> => {
    const id = new BN(nextId++);
    const order: NewOrder = {
      id,
      title: "Кроссовки, размер 42",
      price: new BN(PRICE * UNIT),
      guarantee: new BN(GUARANTEE * UNIT),
      shipTime: DAY,
      receiveTime: DAY,
      arbiter: arbiter.publicKey,
      ...terms,
    };
    await send(await client.create(seller.publicKey, order), [seller]);
    return (await client.order(client.orderAddress(seller.publicKey, id)))!;
  };
  const reload = async (o: Order) => (await client.order(o.address))!;
  const paid = async (terms: Partial<NewOrder> = {}) => {
    const order = await create(terms);
    await send(await client.pay(buyer.publicKey, order), [buyer]);
    return reload(order);
  };
  const shipped = async (terms: Partial<NewOrder> = {}) => {
    const order = await paid(terms);
    await send(await client.markShipped(seller.publicKey, order, "TRACK-1"), [seller]);
    return reload(order);
  };
  const disputed = async () => {
    const order = await shipped();
    await send(await client.openDispute(buyer.publicKey, order), [buyer]);
    return reload(order);
  };
  const fails = async (instructions: Promise<TransactionInstruction[]> | TransactionInstruction[], signer: Keypair, code: string) => {
    let error: any;
    await send(await instructions, [signer]).catch((e) => (error = e));
    expect(error, `expected ${code}, but the transaction passed`).to.not.equal(undefined);
    expect([error.message, ...(error.logs ?? error.transactionLogs ?? [])].join("\n")).to.include(code);
  };

  before(async () => {
    const { safeDeal } = programs(admin);
    const [money, shares] = await Promise.all([createMint(admin, admin.publicKey), createMint(admin, admin.publicKey)]);
    client = new SafeDealClient(safeDeal, money, shares);
    await send(
      [seller, buyer, arbiter, stranger].map((k) =>
        SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: LAMPORTS_PER_SOL }),
      ),
      [admin],
    );
    await Promise.all([
      mintTokens(admin, shares, seller.publicKey, 1000),
      mintTokens(admin, money, buyer.publicKey, 10_000),
      mintTokens(admin, money, seller.publicKey, 1000),
      mintTokens(admin, money, arbiter.publicKey, 1000),
    ]);
  });

  it("good deal: the seller gets the price and the guarantee back", async () => {
    const before = await balances();
    const order = await shipped();
    expect(order.status).to.equal("shipped");
    expect(order.tracking).to.equal("TRACK-1");
    expect(await change(before)).to.deep.equal([0, -GUARANTEE, -PRICE, 0]);

    await send(await client.finish("confirmReceived", buyer.publicKey, order), [buyer]);
    expect((await reload(order)).status).to.equal("completed");
    expect(await change(before)).to.deep.equal([PRICE, 0, -PRICE, 0]);

    const { escrow, guaranteeVault } = client.escrowAddresses(order.address);
    expect(await connection.getAccountInfo(escrow)).to.equal(null);
    expect(await connection.getAccountInfo(guaranteeVault)).to.equal(null);
    await fails(client.finish("confirmReceived", buyer.publicKey, order), buyer, "Error");
    expect(await change(before)).to.deep.equal([PRICE, 0, -PRICE, 0]);
  });

  it("time limits: a cheating seller loses the guarantee, a silent buyer cannot block the payment", async () => {
    const before = await balances();
    const [notShipped, noAnswer] = [await paid({ shipTime: 10 }), await shipped({ receiveTime: 10 })];
    await fails(client.finish("refundNotShipped", buyer.publicKey, notShipped), buyer, "DeadlineNotReached");
    await fails(client.finish("claimNoAnswer", seller.publicKey, noAnswer), seller, "DeadlineNotReached");

    await new Promise((r) => setTimeout(r, 14_000));
    await fails(client.markShipped(seller.publicKey, notShipped, "late"), seller, "DeadlinePassed");
    await send(await client.finish("refundNotShipped", buyer.publicKey, notShipped), [buyer]);
    expect(await change(before)).to.deep.equal([0, -2 * GUARANTEE, -PRICE, GUARANTEE]);

    await send(await client.finish("claimNoAnswer", seller.publicKey, noAnswer), [seller]);
    expect(await change(before)).to.deep.equal([PRICE, -GUARANTEE, -PRICE, GUARANTEE]);
  });

  it("dispute: the arbiter gives everything to the winner", async () => {
    const before = await balances();
    const first = await disputed();
    await fails(client.finish("claimNoAnswer", seller.publicKey, first), seller, "WrongStage");
    await send(await client.resolve(arbiter.publicKey, first, true), [arbiter]);
    expect((await reload(first)).status).to.equal("refunded");
    expect(await change(before)).to.deep.equal([0, -GUARANTEE, 0, GUARANTEE]);

    const second = await disputed();
    await send(await client.resolve(arbiter.publicKey, second, false), [arbiter]);
    expect((await reload(second)).status).to.equal("completed");
    expect(await change(before)).to.deep.equal([PRICE, -GUARANTEE, -PRICE, GUARANTEE]);
  });

  it("the seller can return the money without a penalty, or cancel an unpaid order", async () => {
    const before = await balances();
    await send(await client.finish("refundBySeller", seller.publicKey, await disputed()), [seller]);
    expect(await change(before)).to.deep.equal([0, 0, 0, 0]);

    const unpaid = await create();
    await send(await client.finish("cancel", seller.publicKey, unpaid), [seller]);
    expect(await change(before)).to.deep.equal([0, 0, 0, 0]);
    await fails(client.pay(buyer.publicKey, unpaid), buyer, "Error");
  });

  it("works without a guarantee", async () => {
    const before = await balances();
    const order = await paid({ guarantee: new BN(0) });
    await send(await client.finish("confirmReceived", buyer.publicKey, order), [buyer]);
    expect(await change(before)).to.deep.equal([PRICE, 0, -PRICE, 0]);
  });

  it("security: nobody can act for another party or redirect the money", async () => {
    const before = await balances();
    const order = await disputed();
    await fails(client.finish("confirmReceived", stranger.publicKey, order), stranger, "WrongSigner");
    await fails(client.finish("confirmReceived", seller.publicKey, order), seller, "WrongSigner");
    await fails(client.finish("refundBySeller", buyer.publicKey, order), buyer, "WrongSigner");
    await fails(client.resolve(seller.publicKey, order, false), seller, "WrongSigner");
    await fails(client.openDispute(stranger.publicKey, order), stranger, "WrongSigner");

    // The arbiter rules for the buyer but puts their own accounts as the recipient
    const theft = await client.resolve(arbiter.publicKey, { ...order, buyer: arbiter.publicKey }, true);
    await fails(theft, arbiter, "WrongRecipient");
    await send(await client.finish("refundBySeller", seller.publicKey, order), [seller]);
    expect(await change(before)).to.deep.equal([0, 0, 0, 0]);
  });

  it("security: stages cannot be skipped and roles cannot be mixed", async () => {
    const order = await create();
    await fails(client.pay(seller.publicKey, order), seller, "SameParty");
    await fails(client.pay(arbiter.publicKey, order), arbiter, "SameParty");
    await fails(client.markShipped(seller.publicKey, order, ""), seller, "WrongStage");
    await fails(client.finish("refundBySeller", seller.publicKey, order), seller, "WrongStage");
    await send(await client.pay(buyer.publicKey, order), [buyer]);
    const now = await reload(order);
    await fails(client.pay(buyer.publicKey, now), buyer, "WrongStage");
    await fails(client.finish("cancel", seller.publicKey, now), seller, "WrongStage");
    await fails(client.openDispute(buyer.publicKey, now), buyer, "WrongStage");
    await send(await client.finish("refundBySeller", seller.publicKey, now), [seller]);
  });

  it("rejects bad terms", async () => {
    const attempt = (terms: Partial<NewOrder>) =>
      client.create(seller.publicKey, {
        id: new BN(nextId++),
        title: "x",
        price: new BN(1),
        guarantee: new BN(0),
        shipTime: DAY,
        receiveTime: DAY,
        arbiter: arbiter.publicKey,
        ...terms,
      });
    await fails(attempt({ price: new BN(0) }), seller, "ZeroPrice");
    await fails(attempt({ title: "" }), seller, "BadText");
    await fails(attempt({ title: "x".repeat(101) }), seller, "BadText");
    await fails(attempt({ shipTime: 1 }), seller, "BadTimeLimit");
    await fails(attempt({ receiveTime: 100 * DAY }), seller, "BadTimeLimit");
    await fails(attempt({ arbiter: seller.publicKey }), seller, "SameParty");
  });

  it("finds orders by role", async () => {
    for (const k of [seller, buyer, arbiter]) expect((await client.ordersOf(k.publicKey)).length).to.be.greaterThan(5);
    expect(await client.ordersOf(stranger.publicKey)).to.deep.equal([]);
  });
});
