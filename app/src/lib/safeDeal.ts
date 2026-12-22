// Client for the Safe Deal program. Used by the site and the tests.
import { Program } from "@anchor-lang/core";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";

export type OrderStatus = "created" | "paid" | "shipped" | "disputed" | "completed" | "refunded" | "cancelled";

export interface Order {
  address: PublicKey;
  seller: PublicKey;
  /** null until somebody pays */
  buyer: PublicKey | null;
  arbiter: PublicKey;
  priceMint: PublicKey;
  guaranteeMint: PublicKey;
  /** Base units (6 decimals) */
  price: number;
  guarantee: number;
  shipTime: number;
  receiveTime: number;
  deadline: number;
  createdAt: number;
  status: OrderStatus;
  title: string;
  tracking: string;
}

export interface NewOrder {
  id: BN;
  title: string;
  price: BN;
  guarantee: BN;
  shipTime: number;
  receiveTime: number;
  arbiter: PublicKey;
}

type FinishMethod = "cancel" | "confirmReceived" | "refundBySeller" | "refundNotShipped" | "claimNoAnswer";

const seed = (s: string) => new TextEncoder().encode(s);

export class SafeDealClient {
  constructor(
    readonly program: Program<any>,
    readonly priceMint: PublicKey,
    readonly guaranteeMint: PublicKey,
  ) {}

  private find(...seeds: Uint8Array[]) {
    return PublicKey.findProgramAddressSync(seeds, this.program.programId)[0];
  }

  orderAddress(seller: PublicKey, id: BN) {
    return this.find(seed("order"), seller.toBytes(), Uint8Array.from(id.toArray("le", 8)));
  }

  escrowAddresses(order: PublicKey) {
    return {
      escrow: this.find(seed("escrow"), order.toBytes()),
      guaranteeVault: this.find(seed("guarantee"), order.toBytes()),
    };
  }

  private parse(address: PublicKey, o: any): Order {
    return {
      address,
      seller: o.seller,
      buyer: o.buyer.equals(PublicKey.default) ? null : o.buyer,
      arbiter: o.arbiter,
      priceMint: o.priceMint,
      guaranteeMint: o.guaranteeMint,
      price: o.price.toNumber(),
      guarantee: o.guarantee.toNumber(),
      shipTime: o.shipTime.toNumber(),
      receiveTime: o.receiveTime.toNumber(),
      deadline: o.deadline.toNumber(),
      createdAt: o.createdAt.toNumber(),
      status: Object.keys(o.status)[0] as OrderStatus,
      title: o.title,
      tracking: o.tracking,
    };
  }

  /** Orders in other tokens are hidden: a fake "USDC" must not look like the real one. */
  isTrusted(order: Order) {
    return order.priceMint.equals(this.priceMint) && order.guaranteeMint.equals(this.guaranteeMint);
  }

  async order(address: PublicKey): Promise<Order | null> {
    const o = await (this.program.account as any).order.fetchNullable(address);
    return o && this.parse(address, o);
  }

  /** Orders where the wallet is the seller, the buyer or the arbiter, newest first */
  async ordersOf(user: PublicKey): Promise<Order[]> {
    // seller, buyer and arbiter are the first three fields after the 8-byte discriminator
    const found = await Promise.all(
      [8, 40, 72].map((offset) =>
        (this.program.account as any).order.all([{ memcmp: { offset, bytes: user.toBase58() } }]),
      ),
    );
    const byAddress = new Map<string, Order>();
    for (const { publicKey, account } of found.flat()) {
      byAddress.set(publicKey.toBase58(), this.parse(publicKey, account));
    }
    return [...byAddress.values()].filter((o) => this.isTrusted(o)).sort((a, b) => b.createdAt - a.createdAt);
  }

  private ensureAta(payer: PublicKey, owner: PublicKey, mint: PublicKey) {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    return createAssociatedTokenAccountIdempotentInstruction(payer, ata, owner, mint);
  }

  async create(seller: PublicKey, o: NewOrder): Promise<TransactionInstruction[]> {
    const order = this.orderAddress(seller, o.id);
    return [
      this.ensureAta(seller, seller, this.guaranteeMint),
      await this.program.methods
        .createOrder(o.id, o.title, o.price, o.guarantee, new BN(o.shipTime), new BN(o.receiveTime))
        .accountsPartial({
          order,
          ...this.escrowAddresses(order),
          priceMint: this.priceMint,
          guaranteeMint: this.guaranteeMint,
          sellerGuarantee: getAssociatedTokenAddressSync(this.guaranteeMint, seller),
          arbiter: o.arbiter,
          seller,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    ];
  }

  async pay(buyer: PublicKey, order: Order): Promise<TransactionInstruction[]> {
    return [
      await this.program.methods
        .pay()
        .accountsPartial({
          order: order.address,
          escrow: this.escrowAddresses(order.address).escrow,
          buyerToken: getAssociatedTokenAddressSync(order.priceMint, buyer),
          buyer,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ];
  }

  async markShipped(seller: PublicKey, order: Order, tracking: string): Promise<TransactionInstruction[]> {
    return [await this.program.methods.markShipped(tracking).accountsPartial({ order: order.address, seller }).instruction()];
  }

  async openDispute(buyer: PublicKey, order: Order): Promise<TransactionInstruction[]> {
    return [await this.program.methods.openDispute().accountsPartial({ order: order.address, buyer }).instruction()];
  }

  private async finishWith(method: any, signer: PublicKey, order: Order, priceOwner: PublicKey, guaranteeOwner: PublicKey) {
    return [
      this.ensureAta(signer, priceOwner, order.priceMint),
      this.ensureAta(signer, guaranteeOwner, order.guaranteeMint),
      await method
        .accountsPartial({
          order: order.address,
          ...this.escrowAddresses(order.address),
          priceTo: getAssociatedTokenAddressSync(order.priceMint, priceOwner),
          guaranteeTo: getAssociatedTokenAddressSync(order.guaranteeMint, guaranteeOwner),
          seller: order.seller,
          signer,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ] as TransactionInstruction[];
  }

  finish(method: FinishMethod, signer: PublicKey, order: Order): Promise<TransactionInstruction[]> {
    const buyer = order.buyer ?? order.seller;
    const [priceOwner, guaranteeOwner] = {
      cancel: [order.seller, order.seller],
      confirmReceived: [order.seller, order.seller],
      claimNoAnswer: [order.seller, order.seller],
      refundBySeller: [buyer, order.seller],
      refundNotShipped: [buyer, buyer],
    }[method];
    return this.finishWith(this.program.methods[method](), signer, order, priceOwner, guaranteeOwner);
  }

  resolve(arbiter: PublicKey, order: Order, buyerWins: boolean): Promise<TransactionInstruction[]> {
    const winner = buyerWins ? order.buyer! : order.seller;
    return this.finishWith(this.program.methods.resolveDispute(buyerWins), arbiter, order, winner, winner);
  }
}
