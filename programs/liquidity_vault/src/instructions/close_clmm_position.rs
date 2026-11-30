use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::VaultState;

#[derive(Accounts)]
pub struct CloseClmmPosition<'info> {
    #[account(
        mut,
        seeds = [VaultState::SEED_PREFIX, vault.token_a_mint.as_ref(), vault.token_b_mint.as_ref()],
        bump = vault.bump,
        has_one = admin @ VaultError::Unauthorized
    )]
    pub vault: Account<'info, VaultState>,

    /// CHECK: PDA authority of the vault
    #[account(
        seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()],
        bump = vault.vault_auth_bump
    )]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        mut,
        address = vault.vault_token_a
    )]
    pub vault_token_a: Account<'info, TokenAccount>,

    #[account(
        mut,
        address = vault.vault_token_b
    )]
    pub vault_token_b: Account<'info, TokenAccount>,

    /// Pool token A vault
    #[account(mut)]
    pub pool_token_a_vault: Account<'info, TokenAccount>,

    /// Pool token B vault
    #[account(mut)]
    pub pool_token_b_vault: Account<'info, TokenAccount>,

    pub admin: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct PositionClosedEvent {
    pub vault: Pubkey,
    pub returned_a: u64,
    pub returned_b: u64,
    pub timestamp: i64,
}

pub fn handler(
    ctx: Context<CloseClmmPosition>,
    returned_amount_a: u64,
    returned_amount_b: u64,
    min_amount_a: u64,
    min_amount_b: u64,
) -> Result<()> {
    let vault = &ctx.accounts.vault;
    require!(vault.in_clmm_position, VaultError::NoActivePosition);

    // Slippage checks on position withdrawal
    require!(returned_amount_a >= min_amount_a, VaultError::SlippageExceeded);
    require!(returned_amount_b >= min_amount_b, VaultError::SlippageExceeded);

    // Transfer Token A from pool back to vault
    if returned_amount_a > 0 {
        let cpi_transfer_a = Transfer {
            from: ctx.accounts.pool_token_a_vault.to_account_info(),
            to: ctx.accounts.vault_token_a.to_account_info(),
            authority: ctx.accounts.admin.to_account_info(),
        };
        let cpi_ctx_a = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            cpi_transfer_a,
        );
        token::transfer(cpi_ctx_a, returned_amount_a)?;
    }

    // Transfer Token B from pool back to vault
    if returned_amount_b > 0 {
        let cpi_transfer_b = Transfer {
            from: ctx.accounts.pool_token_b_vault.to_account_info(),
            to: ctx.accounts.vault_token_b.to_account_info(),
            authority: ctx.accounts.admin.to_account_info(),
        };
        let cpi_ctx_b = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            cpi_transfer_b,
        );
        token::transfer(cpi_ctx_b, returned_amount_b)?;
    }

    let clock = Clock::get()?;
    let vault_mut = &mut ctx.accounts.vault;
    vault_mut.in_clmm_position = false;
    vault_mut.tick_lower = 0;
    vault_mut.tick_upper = 0;
    vault_mut.position_nft_mint = Pubkey::default();

    emit!(PositionClosedEvent {
        vault: vault_mut.key(),
        returned_a: returned_amount_a,
        returned_b: returned_amount_b,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Week 13: CLMM Position closed! Tokens returned: A: {}, B: {}. Vault unlocked for deposits/withdrawals.",
        returned_amount_a,
        returned_amount_b
    );

    Ok(())
}
