use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("LVLt111111111111111111111111111111111111111");

#[program]
pub mod liquidity_vault {
    use super::*;

    /// Week 8: Initialize Vault skeleton, share-token mint, and token reserve vaults
    pub fn create_vault(ctx: Context<CreateVault>) -> Result<()> {
        instructions::create_vault::handler(ctx)
    }

    /// Week 8: Open User Position Card (PDA)
    pub fn open_position(ctx: Context<OpenPosition>) -> Result<()> {
        instructions::open_position::handler(ctx)
    }

    /// Week 9: Deposit tokens, calculate proportional shares, CPI mint share-tokens
    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::deposit::handler(ctx, amount)
    }

    /// Week 10: Withdraw tokens, burn share-tokens via CPI, return tokens from vault
    pub fn withdraw(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
        instructions::withdraw::handler(ctx, shares)
    }

    /// Week 12: Swap tokens through Raydium CLMM / AMM with slippage protection
    pub fn swap_tokens(
        ctx: Context<SwapTokens>,
        amount_in: u64,
        min_amount_out: u64,
    ) -> Result<()> {
        instructions::swap_tokens::handler(ctx, amount_in, min_amount_out)
    }

    /// Week 13: Open concentrated liquidity position in CLMM pool within tick range
    pub fn open_clmm_position(
        ctx: Context<OpenClmmPosition>,
        tick_lower: i32,
        tick_upper: i32,
        amount_a: u64,
        amount_b: u64,
    ) -> Result<()> {
        instructions::open_clmm_position::handler(ctx, tick_lower, tick_upper, amount_a, amount_b)
    }

    /// Week 13: Collect trading fees earned by the CLMM position (increases share price!)
    pub fn collect_fees(ctx: Context<CollectFees>, fee_amount: u64) -> Result<()> {
        instructions::collect_fees::handler(ctx, fee_amount)
    }

    /// Week 13: Close CLMM position, withdraw liquidity back to vault, unlock deposits/withdrawals
    pub fn close_clmm_position(
        ctx: Context<CloseClmmPosition>,
        returned_amount_a: u64,
        returned_amount_b: u64,
        min_amount_a: u64,
        min_amount_b: u64,
    ) -> Result<()> {
        instructions::close_clmm_position::handler(
            ctx,
            returned_amount_a,
            returned_amount_b,
            min_amount_a,
            min_amount_b,
        )
    }
}
