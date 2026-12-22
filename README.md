# Liquidity Vault и «Безопасная покупка» на Solana

В проекте три части:

- **Liquidity Vault**: общее хранилище токенов, которое размещает средства в настоящем пуле **Raydium CLMM** и делит комиссии между вкладчиками.
- **Безопасная покупка** (собственный MVP): защита от обмана при предоплате. Деньги покупателя хранит программа, пока товар не получен.
- **SolQuest**: профиль, счётчик действий и наградные токены.

Сеть: Solana **devnet**. Токены USDe и USDC здесь тестовые, их выпускает скрипт проекта, ценности у них нет.

## Адреса в devnet

| Что | Адрес |
|---|---|
| Программа Liquidity Vault | [`HXHxt3fvUxSSwFiL9V13fjv6wsVgHJnS9zyq4tJumSha`](https://explorer.solana.com/address/HXHxt3fvUxSSwFiL9V13fjv6wsVgHJnS9zyq4tJumSha?cluster=devnet) |
| Программа SolQuest | [`9KTUfdFjZNnaXnQ6et2foytC3xtE2fD5E12dKuDhTVyC`](https://explorer.solana.com/address/9KTUfdFjZNnaXnQ6et2foytC3xtE2fD5E12dKuDhTVyC?cluster=devnet) |
| Программа «Безопасная покупка» | [`UhqE1bnZBUTwxo3UaF6dRgBLqRbjK5ot7XRNyF11Ws1`](https://explorer.solana.com/address/UhqE1bnZBUTwxo3UaF6dRgBLqRbjK5ot7XRNyF11Ws1?cluster=devnet) |
| Vault | [`Cd4jGzVaL8sgyYHXRdmzYqzNY4kaFbvGzteD8YAMfDyd`](https://explorer.solana.com/address/Cd4jGzVaL8sgyYHXRdmzYqzNY4kaFbvGzteD8YAMfDyd?cluster=devnet) |
| Пул Raydium CLMM | [`CKY9RVsnU4iRVViVjmWBkJCHkegAr485z8MEF53KKdaN`](https://explorer.solana.com/address/CKY9RVsnU4iRVViVjmWBkJCHkegAr485z8MEF53KKdaN?cluster=devnet) |
| USDe (тестовый) | [`2eyUR14UeutBUDwJX5oR6Kygcurz4EYyfyqM8NYr2VFv`](https://explorer.solana.com/address/2eyUR14UeutBUDwJX5oR6Kygcurz4EYyfyqM8NYr2VFv?cluster=devnet) |
| USDC (тестовый) | [`5CxNxdkJx2q5xS6Z8x4rnP3w1wtiTxMY7ts2QFULPdye`](https://explorer.solana.com/address/5CxNxdkJx2q5xS6Z8x4rnP3w1wtiTxMY7ts2QFULPdye?cluster=devnet) |

Примеры транзакций: [обмен](https://explorer.solana.com/tx/4VPaptD7LaXTEwdp1sikd83Ge3RgfJAMLoaFoaoTkWxHyrsEBUoucS2a4ZnFZa1pM3bNcLbgztboTPdKwAUuhi3v?cluster=devnet), [открытие позиции](https://explorer.solana.com/tx/3BB8npU6BePgKR3Y3exH4LMZpxSxVXhyexVsZQpP3Q9ZCfSgse8c5Z4wJjyBoJTPmRunYQW6LK1JJPy2rsdAfgoc?cluster=devnet), [сбор комиссий](https://explorer.solana.com/tx/2rWeg8MBQCXtoiCECZdYEjXf4ax4PJnvmF2PHfngg9BB6yy4HjzGR3PnDKa3Jpdo4XCXpfECLauvJMvGuMsoa4wW?cluster=devnet).

## Безопасная покупка

**Проблема.** Продавец в соцсети просит предоплату и пропадает. В личной переписке покупателя никто не защищает.

**Решение.** Деньги хранит программа. Продавец может добавить гарантию долями хранилища: пока сделка идёт, они остаются вложенными, а если продавец обманет, их получит покупатель.

```mermaid
stateDiagram-v2
  [*] --> Создан: продавец
  Создан --> Отменён: продавец
  Создан --> Оплачен: покупатель
  Оплачен --> Отправлен: продавец, пока не вышел срок
  Оплачен --> Возврат: продавец не отправил вовремя
  Отправлен --> Завершён: покупатель подтвердил или молчит дольше срока
  Отправлен --> Спор: покупатель
  Спор --> Завершён: посредник за продавца
  Спор --> Возврат: посредник за покупателя
```

| Чем закончилось | Цена | Гарантия |
|---|---|---|
| Товар получен или покупатель не ответил в срок | продавцу | продавцу |
| Продавец сам вернул деньги | покупателю | продавцу |
| Продавец не отправил товар вовремя | покупателю | покупателю |
| Спор | победителю | победителю |

Условия заказа нельзя изменить после создания. Посредник выбирает победителя, но не может забрать деньги себе. Договориться без посредника можно в любой момент.

**Ограничения.** Программа не видит посылку, поэтому в споре приходится доверять посреднику. Если он не отвечает, а стороны не договорились, деньги остаются в программе. Стоимость гарантии может меняться вместе со стоимостью доли.

Примеры в devnet: [честная продажа](https://explorer.solana.com/tx/28GgdxrrFAuikoNfKxizRFQ91Z6wYNinzjmwWWTM9mfipn2TieketxPy6PFDML2XGaGFRY9Ntwt1feEgd29cfBKj?cluster=devnet), [возврат денег и гарантии от обманщика](https://explorer.solana.com/tx/aCvuWZ8onDwKUZocm7WzcCrvAnouTFFaZfnEECtaTfP37XXXAxWhzbd2uVxB9K7d8rrTWxC9oB2tEK1PrdGVP9P?cluster=devnet).

## Хранилище: как это работает

1. Пользователь вносит USDe и получает share-токены: они показывают его долю в хранилище.
2. Администратор меняет половину на USDC через Raydium и открывает позицию вокруг текущей цены (±6%).
3. Трейдеры торгуют в пуле и платят 0,25% с каждой сделки. Часть этого получает позиция vault.
4. Администратор собирает комиссии. Токенов в vault становится больше, а share-токенов столько же, поэтому каждая доля дорожает.
5. После закрытия позиции пользователь сжигает share-токены и забирает свою часть обоих токенов.

```mermaid
flowchart LR
  U[Кошелёк пользователя] -- deposit: USDe --> P[Программа Liquidity Vault]
  P -- share-токены --> U
  P --> V[(VaultState PDA<br/>учёт и настройки)]
  P --> C[(UserCard PDA<br/>карточка вкладчика)]
  A[Vault Authority PDA] -- владеет --> R[(Резервы USDe и USDC)]
  A -- владеет --> N[NFT позиции]
  P -- CPI с подписью PDA --> X[Raydium CLMM]
  X --- N
```

| Аккаунт | Seeds | Что хранит |
|---|---|---|
| VaultState | `liquidity-vault`, mint A, mint B | администратор, адрес пула, резервы, число долей, позиция |
| Vault Authority | `vault-authority`, vault | данных нет: это «подпись» программы, владелец резервов |
| Share mint | `share-mint`, vault | токен-квитанция, выпускать может только программа |
| UserCard | `user-card`, vault, user | сколько внёс пользователь |

### Формулы

- Доли при вкладе: `вклад × все доли ÷ все USDe в vault`. Первый вклад идёт 1:1.
- Выплата: `доли ÷ все доли × резерв`, отдельно для USDe и USDC.
- Деление всегда округляется вниз, в пользу vault.

### Защита

- Пул фиксируется при создании vault. Даже администратор не может отправить средства в другой пул или на свой счёт.
- Все операции с Raydium доступны только администратору.
- У обмена обязателен минимум на выходе. Если цена ушла, транзакция отменяется целиком.
- Пока открыта позиция, вклады и вывод закрыты. Пока в vault есть USDC, закрыты только вклады: иначе цену доли пришлось бы брать у оракула.

### Ограничения

- Администратор не может перевести средства себе, но сам выбирает момент обмена, диапазон и минимум на выходе. Недобросовестный администратор может задать слишком низкий минимум и заработать на невыгодном для vault обмене. Решение: оракул цены и мультиподпись.
- Если цена уйдёт из диапазона, позиция перестанет зарабатывать, и возможен непостоянный убыток (impermanent loss).
- Аудита программы не было, для настоящих денег она не предназначена.

## Структура

| Папка | Содержимое |
|---|---|
| [programs/liquidity_vault](programs/liquidity_vault/src) | программа vault (Rust, Anchor 1.0.2) |
| [programs/safe_deal](programs/safe_deal/src) | программа «Безопасная покупка» |
| [programs/solquest](programs/solquest/src) | программа SolQuest |
| [app](app/src) | сайт (React, Vite, Tailwind) |
| [app/src/lib](app/src/lib) | клиенты vault, Raydium и безопасной покупки, общие для сайта, скриптов и тестов |
| [scripts](scripts) | настройка devnet, пополнение кошелька, демо в консоли |
| [tests](tests) | сквозные тесты |
| [crates/solquest-cli](crates/solquest-cli/src) | CLI на Rust |
| [docs/DEFENSE.md](docs/DEFENSE.md) | сценарий Demo Day и вопросы жюри |

| Неделя | Где в коде |
|---|---|
| 8. Каркас vault | `create_vault.rs`, `open_position.rs` |
| 9. Депозит | `deposit.rs`, `state/vault.rs` |
| 10. CPI и вывод | `withdraw.rs` |
| 11. Пул CLMM | `scripts/common.ts` → `createPool` |
| 12. Обмен | `swap_tokens.rs` |
| 13. Позиция и комиссии | `open_clmm_position.rs`, `collect_fees.rs`, `close_clmm_position.rs` |
| 14. Свой MVP | `programs/safe_deal`, `app/src/components/SafeDealSection.tsx` |
| 14. Сайт | `app/` |

## Запуск

### Сайт

```bash
npm install
npm run dev
```

Откройте http://localhost:3000 и подключите Phantom в режиме devnet.

### Тесты

Нужны Linux или WSL, Solana CLI 4.3 или новее и Node.js. Скрипт поднимает локальную сеть и копирует в неё программу Raydium из devnet.

```bash
cargo build-sbf --arch v3
npm install
scripts/test-local.sh
cargo test -p liquidity-vault --lib
```

### Своя копия в devnet

```bash
scripts/deploy-devnet.sh                          # выложить все программы
npm run setup                                     # токены, пул, vault, config.json для сайта
npm run fund -- <адрес кошелька> --sol 0.5 --admin # подготовить кошелёк для демо
npm run demo                                      # сценарий хранилища в консоли
npm run demo:deal                                 # две сделки «Безопасной покупки»
```

Путь к ключу задаёт переменная `KEYPAIR`. Адреса программ записаны в `declare_id!`, поэтому для собственной копии нужны свои ключи программ и новые адреса в `lib.rs`, IDL и `Anchor.toml`.

### CLI

```bash
cargo run --manifest-path crates/solquest-cli/Cargo.toml -- vault-inspect --token-a <MINT_A> --token-b <MINT_B>
cargo run --manifest-path crates/solquest-cli/Cargo.toml -- vault-deposit --vault <VAULT> --amount 1000000
```
