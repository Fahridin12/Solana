import { useCallback, useEffect, useMemo, useState } from "react";
import { AnchorProvider, Program } from "@anchor-lang/core";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { Keypair, PublicKey, TransactionInstruction } from "@solana/web3.js";
import BN from "bn.js";

import config from "../config.json";
import dealIdl from "../idl/safe_deal.json";
import vaultIdl from "../idl/liquidity_vault.json";
import { Order, SafeDealClient } from "../lib/safeDeal";
import { errorText, sendTx } from "../lib/tx";
import { UNIT, vaultAddresses } from "../lib/vault";

const PRICE_MINT = new PublicKey(config.mintB);
const SHARE_MINT = vaultAddresses(new PublicKey(vaultIdl.address), new PublicKey(config.mintA), PRICE_MINT).shareMint;
const POLL_MS = 15_000;

export interface OrderForm {
  title: string;
  price: number;
  guarantee: number;
  shipTime: number;
  receiveTime: number;
  arbiter: string;
}

const toUnits = (tokens: number) => new BN(Math.round(tokens * UNIT));

function parseAddress(text: string): PublicKey {
  try {
    return new PublicKey(text.trim());
  } catch {
    throw new Error("Неверный адрес кошелька или заказа. Проверьте, что он скопирован целиком.");
  }
}

/** `linked` is the order address from the ?order= link */
export function useSafeDeal(active: boolean, linked: string | null, onChange: () => void) {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();
  const [orders, setOrders] = useState<Order[]>([]);
  const [linkedOrder, setLinkedOrder] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ctx = useMemo(() => {
    if (!wallet) return null;
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    return { provider, user: wallet.publicKey, client: new SafeDealClient(new Program<any>(dealIdl as any, provider), PRICE_MINT, SHARE_MINT) };
  }, [connection, wallet]);

  const refetch = useCallback(async () => {
    if (!ctx) {
      setOrders([]);
      setLinkedOrder(null);
      return;
    }
    const [mine, byLink] = await Promise.all([
      ctx.client.ordersOf(ctx.user),
      linked ? ctx.client.order(parseAddress(linked)) : null,
    ]);
    if (linked && !byLink) throw new Error("Заказ по этой ссылке не найден.");
    if (byLink && !ctx.client.isTrusted(byLink)) throw new Error("В этом заказе указаны чужие токены. Не оплачивайте его.");
    setOrders(mine);
    setLinkedOrder(byLink);
  }, [ctx, linked]);

  useEffect(() => {
    if (!active) return;
    refetch().catch((e) => setError(errorText(e)));
    // The other party acts from another wallet, so look for changes regularly
    const timer = setInterval(() => refetch().catch(() => {}), POLL_MS);
    return () => clearInterval(timer);
  }, [active, refetch]);

  type Ctx = NonNullable<typeof ctx>;
  const run = async (build: (c: Ctx) => Promise<TransactionInstruction[]>): Promise<string> => {
    setError(null);
    try {
      if (!ctx) throw new Error("Кошелёк не подключён");
      const signature = await sendTx(ctx.provider, await build(ctx));
      onChange();
      await refetch().catch(() => {});
      return signature;
    } catch (e) {
      console.error(e);
      setError(errorText(e));
      throw e;
    }
  };

  return {
    orders,
    linkedOrder,
    error,
    clearError: () => setError(null),
    refresh: () => {
      onChange();
      return refetch().catch((e) => setError(errorText(e)));
    },
    /** Returns the address of the new order */
    create: async (form: OrderForm) => {
      let address = "";
      await run((c) => {
        // A random number keeps order addresses of one seller different
        const id = new BN(Keypair.generate().publicKey.toBytes().slice(0, 8));
        address = c.client.orderAddress(c.user, id).toBase58();
        return Promise.resolve().then(() =>
          c.client.create(c.user, {
            id,
            title: form.title.trim(),
            price: toUnits(form.price),
            guarantee: toUnits(form.guarantee),
            shipTime: form.shipTime,
            receiveTime: form.receiveTime,
            arbiter: parseAddress(form.arbiter),
          }),
        );
      });
      return address;
    },
    pay: (o: Order) => run((c) => c.client.pay(c.user, o)),
    ship: (o: Order, tracking: string) => run((c) => c.client.markShipped(c.user, o, tracking.trim())),
    dispute: (o: Order) => run((c) => c.client.openDispute(c.user, o)),
    finish: (o: Order, method: Parameters<SafeDealClient["finish"]>[0]) => run((c) => c.client.finish(method, c.user, o)),
    resolve: (o: Order, buyerWins: boolean) => run((c) => c.client.resolve(c.user, o, buyerWins)),
  };
}

export type SafeDeal = ReturnType<typeof useSafeDeal>;
