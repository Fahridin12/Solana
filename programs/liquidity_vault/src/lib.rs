use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("HXHxt3fvUxSSwFiL9V13fjv6wsVgHJnS9zyq4tJumSha");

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

    /// Week 12: Swap through Raydium CLMM with slippage protection
    pub fn swap_tokens<'info>(
        ctx: Context<'info, SwapTokens<'info>>,
        amount_in: u64,
        min_amount_out: u64,
        a_to_b: bool,
    ) -> Result<()> {
        instructions::swap_tokens::handler(ctx, amount_in, min_amount_out, a_to_b)
    }

    /// Week 13: Open a concentrated liquidity position within a tick range
    pub fn open_clmm_position<'info>(
        ctx: Context<'info, OpenClmmPosition<'info>>,
        tick_lower: i32,
        tick_upper: i32,
        amount_a_max: u64,
        amount_b_max: u64,
        base_a: bool,
    ) -> Result<()> {
        instructions::open_clmm_position::handler(
            ctx,
            tick_lower,
            tick_upper,
            amount_a_max,
            amount_b_max,
            base_a,
        )
    }

    /// Week 13: Collect trading fees earned by the position (increases share price)
    pub fn collect_fees<'info>(ctx: Context<'info, CollectFees<'info>>) -> Result<()> {
        instructions::collect_fees::handler(ctx)
    }

    /// Week 13: Close the position, return liquidity to the vault, unlock deposits/withdrawals
    pub fn close_clmm_position<'info>(
        ctx: Context<'info, CloseClmmPosition<'info>>,
        min_amount_a: u64,
        min_amount_b: u64,
    ) -> Result<()> {
        instructions::close_clmm_position::handler(ctx, min_amount_a, min_amount_b)
    }

    /// Hand the administrator role over to another wallet
    pub fn transfer_admin(ctx: Context<TransferAdmin>, new_admin: Pubkey) -> Result<()> {
        instructions::transfer_admin::handler(ctx, new_admin)
    }
}
