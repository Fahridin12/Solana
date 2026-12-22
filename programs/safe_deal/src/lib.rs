//! Safe Deal: the buyer's money waits in escrow until the goods arrive.
use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("UhqE1bnZBUTwxo3UaF6dRgBLqRbjK5ot7XRNyF11Ws1");

#[program]
pub mod safe_deal {
    use super::*;

    pub fn create_order(
        ctx: Context<CreateOrder>,
        id: u64,
        title: String,
        price: u64,
        guarantee: u64,
        ship_time: i64,
        receive_time: i64,
    ) -> Result<()> {
        instructions::create_order(ctx, id, title, price, guarantee, ship_time, receive_time)
    }

    pub fn cancel(ctx: Context<Finish>) -> Result<()> {
        instructions::cancel(ctx)
    }

    pub fn pay(ctx: Context<Pay>) -> Result<()> {
        instructions::pay(ctx)
    }

    pub fn mark_shipped(ctx: Context<SellerStep>, tracking: String) -> Result<()> {
        instructions::mark_shipped(ctx, tracking)
    }

    pub fn confirm_received(ctx: Context<Finish>) -> Result<()> {
        instructions::confirm_received(ctx)
    }

    pub fn refund_by_seller(ctx: Context<Finish>) -> Result<()> {
        instructions::refund_by_seller(ctx)
    }

    pub fn refund_not_shipped(ctx: Context<Finish>) -> Result<()> {
        instructions::refund_not_shipped(ctx)
    }

    pub fn claim_no_answer(ctx: Context<Finish>) -> Result<()> {
        instructions::claim_no_answer(ctx)
    }

    pub fn open_dispute(ctx: Context<BuyerStep>) -> Result<()> {
        instructions::open_dispute(ctx)
    }

    pub fn resolve_dispute(ctx: Context<Finish>, buyer_wins: bool) -> Result<()> {
        instructions::resolve_dispute(ctx, buyer_wins)
    }
}
