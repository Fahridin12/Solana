use crate::errors::DealError;
use crate::state::{Order, OrderStatus};
use anchor_lang::prelude::*;
use anchor_spl::token::{self, CloseAccount, Mint, Token, TokenAccount, Transfer};

fn now() -> Result<i64> {
    Ok(Clock::get()?.unix_timestamp)
}

#[event]
pub struct StatusChanged {
    pub order: Pubkey,
    pub status: OrderStatus,
    pub timestamp: i64,
}

// ---------------------------------------------------------------- create

#[derive(Accounts)]
#[instruction(id: u64)]
pub struct CreateOrder<'info> {
    #[account(
        init,
        payer = seller,
        space = 8 + Order::INIT_SPACE,
        seeds = [Order::SEED, seller.key().as_ref(), &id.to_le_bytes()],
        bump
    )]
    pub order: Box<Account<'info, Order>>,
    #[account(
        init,
        payer = seller,
        seeds = [Order::ESCROW_SEED, order.key().as_ref()],
        bump,
        token::mint = price_mint,
        token::authority = order
    )]
    pub escrow: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = seller,
        seeds = [Order::GUARANTEE_SEED, order.key().as_ref()],
        bump,
        token::mint = guarantee_mint,
        token::authority = order
    )]
    pub guarantee_vault: Box<Account<'info, TokenAccount>>,
    pub price_mint: Box<Account<'info, Mint>>,
    pub guarantee_mint: Box<Account<'info, Mint>>,
    #[account(mut, token::mint = guarantee_mint, token::authority = seller)]
    pub seller_guarantee: Box<Account<'info, TokenAccount>>,
    /// CHECK: any wallet; the buyer sees who it is before paying
    pub arbiter: UncheckedAccount<'info>,
    #[account(mut)]
    pub seller: Signer<'info>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn create_order(
    ctx: Context<CreateOrder>,
    id: u64,
    title: String,
    price: u64,
    guarantee: u64,
    ship_time: i64,
    receive_time: i64,
) -> Result<()> {
    require!(price > 0, DealError::ZeroPrice);
    require!(!title.is_empty() && title.len() <= Order::MAX_TEXT, DealError::BadText);
    let allowed = Order::MIN_TIME..=Order::MAX_TIME;
    require!(allowed.contains(&ship_time) && allowed.contains(&receive_time), DealError::BadTimeLimit);
    require_keys_neq!(ctx.accounts.arbiter.key(), ctx.accounts.seller.key(), DealError::SameParty);

    ctx.accounts.order.set_inner(Order {
        seller: ctx.accounts.seller.key(),
        buyer: Pubkey::default(),
        arbiter: ctx.accounts.arbiter.key(),
        price_mint: ctx.accounts.price_mint.key(),
        guarantee_mint: ctx.accounts.guarantee_mint.key(),
        id,
        price,
        guarantee,
        ship_time,
        receive_time,
        deadline: 0,
        created_at: now()?,
        status: OrderStatus::Created,
        bump: ctx.bumps.order,
        title,
        tracking: String::new(),
    });

    if guarantee > 0 {
        let accounts = Transfer {
            from: ctx.accounts.seller_guarantee.to_account_info(),
            to: ctx.accounts.guarantee_vault.to_account_info(),
            authority: ctx.accounts.seller.to_account_info(),
        };
        token::transfer(CpiContext::new(ctx.accounts.token_program.key(), accounts), guarantee)?;
    }
    emit!(StatusChanged { order: ctx.accounts.order.key(), status: OrderStatus::Created, timestamp: now()? });
    Ok(())
}

// ---------------------------------------------------------------- pay

#[derive(Accounts)]
pub struct Pay<'info> {
    #[account(mut)]
    pub order: Box<Account<'info, Order>>,
    #[account(mut, seeds = [Order::ESCROW_SEED, order.key().as_ref()], bump)]
    pub escrow: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = order.price_mint, token::authority = buyer)]
    pub buyer_token: Box<Account<'info, TokenAccount>>,
    pub buyer: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

pub fn pay(ctx: Context<Pay>) -> Result<()> {
    let buyer = ctx.accounts.buyer.key();
    let order = &mut ctx.accounts.order;
    require!(order.status == OrderStatus::Created, DealError::WrongStage);
    require!(buyer != order.seller && buyer != order.arbiter, DealError::SameParty);

    order.buyer = buyer;
    order.status = OrderStatus::Paid;
    order.deadline = now()? + order.ship_time;

    let accounts = Transfer {
        from: ctx.accounts.buyer_token.to_account_info(),
        to: ctx.accounts.escrow.to_account_info(),
        authority: ctx.accounts.buyer.to_account_info(),
    };
    token::transfer(CpiContext::new(ctx.accounts.token_program.key(), accounts), order.price)?;
    emit!(StatusChanged { order: order.key(), status: order.status, timestamp: now()? });
    Ok(())
}

// ---------------------------------------------------------------- steps without payouts

#[derive(Accounts)]
pub struct SellerStep<'info> {
    #[account(mut, has_one = seller @ DealError::WrongSigner)]
    pub order: Box<Account<'info, Order>>,
    pub seller: Signer<'info>,
}

pub fn mark_shipped(ctx: Context<SellerStep>, tracking: String) -> Result<()> {
    let order = &mut ctx.accounts.order;
    require!(order.status == OrderStatus::Paid, DealError::WrongStage);
    require!(now()? <= order.deadline, DealError::DeadlinePassed);
    require!(tracking.len() <= Order::MAX_TEXT, DealError::BadText);
    order.tracking = tracking;
    order.status = OrderStatus::Shipped;
    order.deadline = now()? + order.receive_time;
    emit!(StatusChanged { order: order.key(), status: order.status, timestamp: now()? });
    Ok(())
}

#[derive(Accounts)]
pub struct BuyerStep<'info> {
    #[account(mut, has_one = buyer @ DealError::WrongSigner)]
    pub order: Box<Account<'info, Order>>,
    pub buyer: Signer<'info>,
}

pub fn open_dispute(ctx: Context<BuyerStep>) -> Result<()> {
    let order = &mut ctx.accounts.order;
    require!(order.status == OrderStatus::Shipped, DealError::WrongStage);
    order.status = OrderStatus::Disputed;
    emit!(StatusChanged { order: order.key(), status: order.status, timestamp: now()? });
    Ok(())
}

// ---------------------------------------------------------------- steps that finish the order

/// Used by every instruction that pays out. The escrow accounts are emptied and closed.
#[derive(Accounts)]
pub struct Finish<'info> {
    #[account(mut, has_one = seller)]
    pub order: Box<Account<'info, Order>>,
    #[account(mut, seeds = [Order::ESCROW_SEED, order.key().as_ref()], bump)]
    pub escrow: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [Order::GUARANTEE_SEED, order.key().as_ref()], bump)]
    pub guarantee_vault: Box<Account<'info, TokenAccount>>,
    /// Receives the price
    #[account(mut, token::mint = order.price_mint)]
    pub price_to: Box<Account<'info, TokenAccount>>,
    /// Receives the guarantee
    #[account(mut, token::mint = order.guarantee_mint)]
    pub guarantee_to: Box<Account<'info, TokenAccount>>,
    /// CHECK: gets back the rent of the escrow accounts, checked by has_one
    #[account(mut)]
    pub seller: UncheckedAccount<'info>,
    pub signer: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

impl<'info> Finish<'info> {
    fn finish(&mut self, status: OrderStatus, price_owner: Pubkey, guarantee_owner: Pubkey) -> Result<()> {
        require_keys_eq!(self.price_to.owner, price_owner, DealError::WrongRecipient);
        require_keys_eq!(self.guarantee_to.owner, guarantee_owner, DealError::WrongRecipient);
        self.order.status = status;

        // The order PDA owns both escrow accounts, so the program signs with its seeds
        let id = self.order.id.to_le_bytes();
        let seeds: &[&[u8]] = &[Order::SEED, self.order.seller.as_ref(), &id, &[self.order.bump]];
        let signer = &[seeds];
        for (from, to) in [(&self.escrow, &self.price_to), (&self.guarantee_vault, &self.guarantee_to)] {
            if from.amount > 0 {
                let accounts = Transfer {
                    from: from.to_account_info(),
                    to: to.to_account_info(),
                    authority: self.order.to_account_info(),
                };
                token::transfer(CpiContext::new_with_signer(self.token_program.key(), accounts, signer), from.amount)?;
            }
            let accounts = CloseAccount {
                account: from.to_account_info(),
                destination: self.seller.to_account_info(),
                authority: self.order.to_account_info(),
            };
            token::close_account(CpiContext::new_with_signer(self.token_program.key(), accounts, signer))?;
        }
        emit!(StatusChanged { order: self.order.key(), status, timestamp: now()? });
        Ok(())
    }
}

/// Seller takes the order back while nobody has paid
pub fn cancel(ctx: Context<Finish>) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.seller, DealError::WrongSigner);
    require!(a.order.status == OrderStatus::Created, DealError::WrongStage);
    a.finish(OrderStatus::Cancelled, a.order.seller, a.order.seller)
}

/// Buyer got the goods: the seller receives the price and the guarantee back
pub fn confirm_received(ctx: Context<Finish>) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.buyer, DealError::WrongSigner);
    require!(a.order.is_open(), DealError::WrongStage);
    a.finish(OrderStatus::Completed, a.order.seller, a.order.seller)
}

/// Seller agrees to return the money, no penalty
pub fn refund_by_seller(ctx: Context<Finish>) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.seller, DealError::WrongSigner);
    require!(a.order.is_open(), DealError::WrongStage);
    a.finish(OrderStatus::Refunded, a.order.buyer, a.order.seller)
}

/// Seller took the money and did not ship in time: the buyer gets the price and the guarantee
pub fn refund_not_shipped(ctx: Context<Finish>) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.buyer, DealError::WrongSigner);
    require!(a.order.status == OrderStatus::Paid, DealError::WrongStage);
    require!(now()? > a.order.deadline, DealError::DeadlineNotReached);
    a.finish(OrderStatus::Refunded, a.order.buyer, a.order.buyer)
}

/// Buyer received the parcel and disappeared: the seller gets paid after the deadline
pub fn claim_no_answer(ctx: Context<Finish>) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.seller, DealError::WrongSigner);
    require!(a.order.status == OrderStatus::Shipped, DealError::WrongStage);
    require!(now()? > a.order.deadline, DealError::DeadlineNotReached);
    a.finish(OrderStatus::Completed, a.order.seller, a.order.seller)
}

/// Arbiter decides a dispute. The arbiter can only choose the winner, never take the money.
pub fn resolve_dispute(ctx: Context<Finish>, buyer_wins: bool) -> Result<()> {
    let a = ctx.accounts;
    require_keys_eq!(a.signer.key(), a.order.arbiter, DealError::WrongSigner);
    require!(a.order.status == OrderStatus::Disputed, DealError::WrongStage);
    let (status, winner) = if buyer_wins {
        (OrderStatus::Refunded, a.order.buyer)
    } else {
        (OrderStatus::Completed, a.order.seller)
    };
    a.finish(status, winner, winner)
}
