import React, { useEffect, useState } from "react";
import { Check, Clock, Copy, ExternalLink, PackageCheck, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import { SafeDeal } from "../hooks/useSafeDeal";
import { Order, OrderStatus } from "../lib/safeDeal";
import { UNIT } from "../lib/vault";

interface Props {
  deal: SafeDeal;
  me: string;
  usdcBalance: number;
  shareBalance: number;
  /** Value of one share-token in USDe */
  sharePrice: number;
}

const card = "bg-[#151722] border border-white/10 rounded-2xl p-6";
const field = "w-full bg-[#0c0d14] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#14F195]";
const main = "bg-[#14F195] text-black hover:opacity-90";
const plain = "bg-white/10 text-white hover:bg-white/20";
const danger = "bg-rose-500/20 text-rose-200 border border-rose-500/30 hover:bg-rose-500/30";

const TIMES: [number, string][] = [
  [60, "1 минута (для показа)"],
  [86_400, "1 день"],
  [3 * 86_400, "3 дня"],
  [7 * 86_400, "7 дней"],
  [14 * 86_400, "14 дней"],
];

const STATUS: Record<OrderStatus, [string, string]> = {
  created: ["Ждёт оплаты", "text-sky-300 border-sky-500/30 bg-sky-500/10"],
  paid: ["Оплачен", "text-amber-300 border-amber-500/30 bg-amber-500/10"],
  shipped: ["Отправлен", "text-violet-300 border-violet-500/30 bg-violet-500/10"],
  disputed: ["Спор", "text-rose-300 border-rose-500/30 bg-rose-500/10"],
  completed: ["Завершён", "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"],
  refunded: ["Деньги возвращены", "text-emerald-300 border-emerald-500/30 bg-emerald-500/10"],
  cancelled: ["Отменён", "text-slate-400 border-white/10 bg-white/5"],
};
const FINAL: OrderStatus[] = ["completed", "refunded", "cancelled"];
const STEP_OF: Record<OrderStatus, number> = { created: 0, paid: 1, shipped: 2, disputed: 2, completed: 3, refunded: 2, cancelled: 0 };

type Role = "seller" | "buyer" | "arbiter" | "guest";
const ROLE: Record<Role, string> = { seller: "Вы продавец", buyer: "Вы покупатель", arbiter: "Вы посредник", guest: "Вы ещё не участвуете" };

function roleOf(o: Order, me: string): Role {
  if (o.seller.toBase58() === me) return "seller";
  if (o.buyer?.toBase58() === me) return "buyer";
  if (o.arbiter.toBase58() === me) return "arbiter";
  return "guest";
}

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const orderLink = (address: string) => `${window.location.origin}/?order=${address}`;

function duration(seconds: number) {
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d} д ${h} ч`;
  if (h) return `${h} ч ${m} мин`;
  return m ? `${m} мин ${seconds % 60} с` : `${seconds} с`;
}

/** One sentence: what is going on and who has to act */
function hint(o: Order, role: Role, late: boolean): string {
  switch (o.status) {
    case "created":
      if (role === "seller") return "Отправьте ссылку покупателю. Пока заказ не оплачен, его можно отменить.";
      if (role === "arbiter") return "Ждём оплаты. Вы понадобитесь, только если начнётся спор.";
      return "Проверьте товар, цену и посредника. До получения товара деньги будет хранить программа.";
    case "paid":
      if (role === "seller") return late ? "Срок отправки прошёл. Покупатель может забрать деньги и вашу гарантию." : "Деньги уже в программе. Отправьте товар до конца срока.";
      if (role === "buyer") return late ? "Продавец не отправил товар вовремя. Заберите деньги и его гарантию." : "Деньги хранит программа. Ждём, когда продавец отправит товар.";
      return "Оплачено, продавец готовит отправку.";
    case "shipped":
      if (role === "buyer") return late ? "Срок проверки прошёл: продавец уже может забрать оплату." : "Подтверждайте только после проверки товара. Если что-то не так, откройте спор.";
      if (role === "seller") return late ? "Покупатель не ответил вовремя. Можно забрать оплату." : "Ждём, когда покупатель проверит товар.";
      return "Товар в пути.";
    case "disputed":
      if (role === "arbiter") return "Выслушайте обе стороны и решите, кому отдать деньги и гарантию.";
      return "Решение примет посредник. Договориться самим тоже можно.";
    case "completed":
      return "Продавец получил оплату.";
    case "refunded":
      return "Покупатель получил деньги обратно.";
    case "cancelled":
      return "Продавец отменил заказ до оплаты.";
  }
}

const Person: React.FC<{ label: string; address: string | null }> = ({ label, address }) => (
  <div>
    <span className="block text-[11px] text-slate-500">{label}</span>
    {address ? (
      <a href={`https://explorer.solana.com/address/${address}?cluster=devnet`} target="_blank" rel="noreferrer" title={address} className="font-mono text-slate-200 hover:underline">
        {short(address)}
      </a>
    ) : (
      <span className="text-slate-500">пока нет</span>
    )}
  </div>
);

const CopyLink: React.FC<{ address: string }> = ({ address }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() =>
        navigator.clipboard.writeText(orderLink(address)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        })
      }
      className="inline-flex items-center space-x-1.5 text-xs font-bold text-[#14F195] hover:underline"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
      <span>{copied ? "Ссылка скопирована" : "Скопировать ссылку на заказ"}</span>
    </button>
  );
};

const OrderCard: React.FC<Props & { order: Order; now: number }> = ({ order: o, now, deal, me, usdcBalance, sharePrice }) => {
  const [busy, setBusy] = useState(false);
  const [tracking, setTracking] = useState("");
  const [tx, setTx] = useState<string | null>(null);

  const role = roleOf(o, me);
  const timed = o.status === "paid" || o.status === "shipped";
  // The network clock may lag a little behind the computer clock
  const late = timed && now > o.deadline + 3;
  const price = o.price / UNIT;
  const guarantee = o.guarantee / UNIT;
  const [statusText, statusColor] = STATUS[o.status];
  // A refund is possible before shipping, so it has its own shorter path
  const steps = o.status === "refunded" ? ["Создан", "Оплачен", "Возврат"] : ["Создан", "Оплачен", "Отправлен", "Завершён"];

  const act = async (action: () => Promise<string>) => {
    setBusy(true);
    setTx(null);
    try {
      setTx(await action());
    } catch {
      // the error is already shown in the banner
    } finally {
      setBusy(false);
    }
  };
  const button = (text: string, color: string, action: () => Promise<string>, disabled = false) => (
    <button key={text} disabled={busy || disabled} onClick={() => act(action)} className={`rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${color}`}>
      {text}
    </button>
  );

  const actions: React.ReactNode[] = [];
  if (o.status === "created" && role === "seller") actions.push(button("Отменить заказ", plain, () => deal.finish(o, "cancel")));
  if (o.status === "created" && role === "guest") {
    actions.push(button(`Оплатить ${price} USDC`, main, () => deal.pay(o), usdcBalance < price));
    if (usdcBalance < price) actions.push(<span key="poor" className="self-center text-xs text-amber-300">На кошельке {usdcBalance.toFixed(2)} USDC</span>);
  }
  if (o.status === "paid" && role === "seller" && !late) {
    actions.push(
      <input key="tracking" value={tracking} maxLength={50} onChange={(e) => setTracking(e.target.value)} placeholder="Номер отправления, если есть" className={`${field} sm:w-64`} />,
      button("Товар отправлен", main, () => deal.ship(o, tracking)),
    );
  }
  if (o.status === "paid" && role === "buyer" && late) actions.push(button("Забрать деньги и гарантию", main, () => deal.finish(o, "refundNotShipped")));
  if (o.status === "shipped" && role === "seller" && late) actions.push(button("Забрать оплату", main, () => deal.finish(o, "claimNoAnswer")));
  if (role === "buyer" && (o.status === "shipped" || o.status === "disputed")) actions.push(button("Товар получен, всё хорошо", main, () => deal.finish(o, "confirmReceived")));
  if (role === "buyer" && o.status === "shipped") actions.push(button("Открыть спор", danger, () => deal.dispute(o)));
  if (role === "seller" && !FINAL.includes(o.status) && o.status !== "created") actions.push(button("Вернуть деньги покупателю", plain, () => deal.finish(o, "refundBySeller")));
  if (role === "arbiter" && o.status === "disputed") {
    actions.push(button("Прав покупатель", main, () => deal.resolve(o, true)), button("Прав продавец", plain, () => deal.resolve(o, false)));
  }

  return (
    <article className={card} data-order={o.address.toBase58()}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-lg font-extrabold text-white">{o.title}</h3>
          <span className="text-xs text-slate-400">{ROLE[role]}</span>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-bold ${statusColor}`}>{statusText}</span>
      </div>

      {o.status !== "cancelled" && (
        <ol className="mt-5 grid auto-cols-fr grid-flow-col gap-2 text-[11px]">
          {steps.map((name, i) => (
            <li key={name} className={i <= STEP_OF[o.status] ? "text-slate-200" : "text-slate-500"}>
              <span className={`mb-1.5 block h-1.5 rounded-full ${i <= STEP_OF[o.status] ? "bg-[#14F195]" : "bg-white/10"}`} />
              {name}
            </li>
          ))}
        </ol>
      )}

      <div className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-5">
        <div>
          <span className="block text-[11px] text-slate-500">Цена</span>
          <span className="font-bold text-white">{price} USDC</span>
        </div>
        <div>
          <span className="block text-[11px] text-slate-500">Гарантия продавца</span>
          <span className="font-bold text-white">{guarantee ? `${guarantee} долей` : "нет"}</span>
          {guarantee > 0 && <span className="block text-[11px] text-slate-400">≈ {(guarantee * sharePrice).toFixed(2)} USDe</span>}
        </div>
        <Person label="Продавец" address={o.seller.toBase58()} />
        <Person label="Покупатель" address={o.buyer?.toBase58() ?? null} />
        <Person label="Посредник" address={o.arbiter.toBase58()} />
      </div>
      {o.status === "created" && (
        <p className="mt-3 text-xs text-slate-400">
          На отправку: {duration(o.shipTime)}. На проверку после отправки: {duration(o.receiveTime)}.
        </p>
      )}
      {o.tracking && <p className="mt-3 text-xs text-slate-400">Номер отправления: <span className="font-mono text-slate-200">{o.tracking}</span></p>}

      <div className="mt-5 rounded-xl border border-white/5 bg-[#0c0d14] p-4">
        <p className="text-sm text-slate-200">{hint(o, role, late)}</p>
        {timed && (
          <p className={`mt-1.5 flex items-center space-x-1.5 text-xs ${late ? "text-rose-300" : "text-amber-300"}`}>
            <Clock className="h-3.5 w-3.5" />
            <span>{late ? "Срок прошёл" : `Осталось ${duration(Math.max(0, o.deadline - now))}`}</span>
          </p>
        )}
        {actions.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}
        {busy && <p className="mt-3 text-xs text-slate-400">Подтвердите действие в кошельке и дождитесь сети…</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <CopyLink address={o.address.toBase58()} />
        {tx && (
          <a href={`https://explorer.solana.com/tx/${tx}?cluster=devnet`} target="_blank" rel="noreferrer" className="inline-flex items-center space-x-1 text-xs text-emerald-300 underline">
            <span>Готово, посмотреть транзакцию</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </article>
  );
};

const CreateForm: React.FC<Props & { onCreated: (address: string) => void }> = ({ deal, me, shareBalance, sharePrice, onCreated }) => {
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [guarantee, setGuarantee] = useState("0");
  const [shipTime, setShipTime] = useState(3 * 86_400);
  const [receiveTime, setReceiveTime] = useState(7 * 86_400);
  const [arbiter, setArbiter] = useState("");
  const [busy, setBusy] = useState(false);

  const g = parseFloat(guarantee) || 0;
  const problem = arbiter.trim() === me ? "Посредником должен быть другой человек." : g > shareBalance ? `У вас только ${shareBalance.toFixed(2)} долей.` : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      onCreated(await deal.create({ title, price: parseFloat(price), guarantee: g, shipTime, receiveTime, arbiter }));
      setTitle("");
      setPrice("");
    } catch {
      // the error is already shown in the banner
    } finally {
      setBusy(false);
    }
  };
  const label = (text: string, control: React.ReactNode, note?: string) => (
    <label className="block">
      <span className="mb-1.5 block text-xs font-bold text-slate-300">{text}</span>
      {control}
      {note && <span className="mt-1 block text-[11px] text-slate-500">{note}</span>}
    </label>
  );
  const time = (value: number, set: (v: number) => void) => (
    <select value={value} onChange={(e) => set(Number(e.target.value))} className={field}>
      {TIMES.map(([v, t]) => (
        <option key={v} value={v}>{t}</option>
      ))}
    </select>
  );

  return (
    <form onSubmit={submit} className={`${card} order-last space-y-4 lg:order-first`} aria-label="Новый заказ">
      <div className="flex items-center space-x-2">
        <Plus className="h-5 w-5 text-[#14F195]" />
        <h3 className="text-lg font-bold text-white">Новый заказ</h3>
      </div>
      <p className="text-xs text-slate-400">Заполняет продавец. После создания условия изменить нельзя.</p>
      {label("Товар", <input required maxLength={50} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Кроссовки, размер 42" className={field} />)}
      <div className="grid grid-cols-2 gap-3">
        {label("Цена, USDC", <input required type="number" step="0.01" min="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="100" className={field} />)}
        {label("Гарантия, долей", <input required type="number" step="0.01" min="0" value={guarantee} onChange={(e) => setGuarantee(e.target.value)} className={field} />, `≈ ${(g * sharePrice).toFixed(2)} USDe, у вас ${shareBalance.toFixed(2)}`)}
      </div>
      <p className="text-[11px] text-slate-500">
        Гарантию получит покупатель, если вы не отправите товар или проиграете спор. Это ваши доли из хранилища, они продолжают в нём работать.
      </p>
      <div className="grid grid-cols-2 gap-3">
        {label("Срок отправки", time(shipTime, setShipTime))}
        {label("Срок проверки", time(receiveTime, setReceiveTime))}
      </div>
      {label("Адрес посредника", <input required value={arbiter} onChange={(e) => setArbiter(e.target.value)} placeholder="Адрес кошелька Solana" className={field} />, "Человек, которому доверяют обе стороны. Он решает споры, но забрать деньги себе не может.")}
      {problem && <p className="text-xs text-rose-300">{problem}</p>}
      <button disabled={busy || !!problem} className={`w-full rounded-xl py-3 text-sm font-extrabold disabled:opacity-40 ${main}`}>
        {busy ? "Подтвердите в кошельке…" : "Создать заказ"}
      </button>
    </form>
  );
};

export const SafeDealSection: React.FC<Props> = (props) => {
  const { deal } = props;
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [showFinished, setShowFinished] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const linked = deal.linkedOrder;
  const others = deal.orders.filter((o) => !linked || !o.address.equals(linked.address));
  const visible = others.filter((o) => FINAL.includes(o.status) === showFinished);
  const count = (finished: boolean) => others.filter((o) => FINAL.includes(o.status) === finished).length;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
      <CreateForm
        {...props}
        onCreated={(address) => {
          setCreated(address);
          setShowFinished(false);
        }}
      />

      <div className="space-y-4 lg:col-span-2">
        {created && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200">
            <span>Заказ создан. Отправьте ссылку покупателю.</span>
            <CopyLink address={created} />
          </div>
        )}
        {linked && (
          <section className="space-y-3">
            <h2 className="flex items-center space-x-2 font-bold text-white">
              <ShieldCheck className="h-5 w-5 text-[#14F195]" />
              <span>Заказ по ссылке</span>
            </h2>
            <OrderCard {...props} order={linked} now={now} />
          </section>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center space-x-2 font-bold text-white">
            <PackageCheck className="h-5 w-5 text-[#14F195]" />
            <span>Мои заказы</span>
          </h2>
          <div className="flex items-center space-x-2 text-xs font-bold">
            {[false, true].map((finished) => (
              <button key={String(finished)} onClick={() => setShowFinished(finished)} className={`rounded-lg px-3 py-1.5 ${showFinished === finished ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"}`}>
                {finished ? "Завершённые" : "Активные"} ({count(finished)})
              </button>
            ))}
            <button onClick={deal.refresh} aria-label="Обновить" title="Обновить" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>
        {visible.map((o) => (
          <OrderCard key={o.address.toBase58()} {...props} order={o} now={now} />
        ))}
        {visible.length === 0 && (
          <p className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-slate-400">
            {showFinished ? "Завершённых заказов пока нет." : "Активных заказов нет. Создайте первый или откройте ссылку от продавца."}
          </p>
        )}
      </div>
    </div>
  );
};
