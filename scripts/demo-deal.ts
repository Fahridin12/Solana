// Safe Deal from the command line: one honest sale and one cheating seller.
// The KEYPAIR wallet is the seller. The buyer and the arbiter are temporary wallets.
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import BN from "bn.js";
import * as fs from "fs";
import { SafeDealClient } from "../app/src/lib/safeDeal";
import { UNIT, VaultClient } from "../app/src/lib/vault";
import { CONFIG_PATH, loadKeypair, mintTokens, programs, send } from "./common";

const GUARANTEE = 5;

async function main() {
  const seller = loadKeypair();
  const [buyer, arbiter] = [Keypair.generate(), Keypair.generate()];
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const { vault, raydium, safeDeal } = programs(seller);
  const usdc = new PublicKey(config.mintB);
  const pot = new VaultClient(vault, raydium, new PublicKey(config.mintA), usdc);
  const client = new SafeDealClient(safeDeal, usdc, pot.addr.shareMint);
  const link = (name: string, tx: string) => console.log(`${name}\n  https://explorer.solana.com/tx/${tx}?cluster=devnet`);

  await send([SystemProgram.transfer({ fromPubkey: seller.publicKey, toPubkey: buyer.publicKey, lamports: 2e7 })], [seller]);
  await mintTokens(seller, usdc, buyer.publicKey, 200);
  // The guarantee is paid in vault shares, so the seller needs a small deposit
  const card = (await pot.card(seller.publicKey)) ? [] : [await pot.openCard(seller.publicKey)];
  await send([...card, ...(await pot.deposit(seller.publicKey, new BN(2 * GUARANTEE * UNIT)))], [seller]);

  const paidOrder = async (title: string, shipTime: number) => {
    const id = new BN(Keypair.generate().publicKey.toBytes().slice(0, 8));
    const terms = { id, title, price: new BN(100 * UNIT), guarantee: new BN(GUARANTEE * UNIT), shipTime, receiveTime: 86_400, arbiter: arbiter.publicKey };
    link(`${title}: заказ создан`, await send(await client.create(seller.publicKey, terms), [seller]));
    const order = (await client.order(client.orderAddress(seller.publicKey, id)))!;
    link(`${title}: покупатель оплатил`, await send(await client.pay(buyer.publicKey, order), [buyer]));
    return (await client.order(order.address))!;
  };

  const honest = await paidOrder("Честная продажа", 86_400);
  link("Честная продажа: товар отправлен", await send(await client.markShipped(seller.publicKey, honest, "RU123456"), [seller]));
  link("Честная продажа: товар получен, продавцу ушла оплата", await send(await client.finish("confirmReceived", buyer.publicKey, honest), [buyer]));

  const cheat = await paidOrder("Обманщик", 10);
  await new Promise((r) => setTimeout(r, 20_000));
  link("Обманщик: покупатель вернул деньги и получил гарантию", await send(await client.finish("refundNotShipped", buyer.publicKey, cheat), [buyer]));

  // The guarantee is real money: the buyer exchanges the shares for tokens in the vault
  const shares = new BN(GUARANTEE * UNIT);
  link(
    "Обманщик: покупатель обменял гарантию на токены",
    await send([await pot.openCard(buyer.publicKey), ...(await pot.withdraw(buyer.publicKey, shares))], [buyer]),
  );
  await send(await pot.withdraw(seller.publicKey, shares), [seller]);

  console.log("Итог:", (await client.order(honest.address))!.status, "/", (await client.order(cheat.address))!.status);
  console.log("Заказов найдено у покупателя:", (await client.ordersOf(buyer.publicKey)).length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
