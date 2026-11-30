use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::VaultState;

#[derive(Accounts)]
pub struct OpenClmmPosition<'info> {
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

    /// CLMM pool token A vault
    #[account(mut)]
    pub pool_token_a_vault: Account<'info, TokenAccount>,

    /// CLMM pool token B vault
    #[account(mut)]
    pub pool_token_b_vault: Account<'info, TokenAccount>,

    /// Position NFT mint representing the CLMM position
    pub position_nft_mint: Account<'info, Mint>,

    pub admin: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct PositionOpenedEvent {
    pub vault: Pubkey,
    pub tick_lower: i32,
    pub tick_upper: i32,
    pub amount_a: u64,
    pub amount_b: u64,
    pub position_nft: Pubkey,
    pub timestamp: i64,
}

pub fn handler(
    ctx: Context<OpenClmmPosition>,
    tick_lower: i32,
    tick_upper: i32,
    amount_a: u64,
    amount_b: u64,
) -> Result<()> {
    require!(tick_lower < tick_upper, VaultError::InvalidTickRange);

    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::PositionAlreadyOpen);

    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    // Transfer Token A from vault to CLMM pool
    if amount_a > 0 {
        let cpi_transfer_a = Transfer {
            from: ctx.accounts.vault_token_a.to_account_info(),
            to: ctx.accounts.pool_token_a_vault.to_account_info(),
            authority: ctx.accounts.vault_authority.to_account_info(),
        };
        let cpi_ctx_a = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_transfer_a,
            signer,
        );
        token::transfer(cpi_ctx_a, amount_a)?;
    }

    // Transfer Token B from vault to CLMM pool
    if amount_b > 0 {
        let cpi_transfer_b = Transfer {
            from: ctx.accounts.vault_token_b.to_account_info(),
            to: ctx.accounts.pool_token_b_vault.to_account_info(),
            authority: ctx.accounts.vault_authority.to_account_info(),
        };
        let cpi_ctx_b = CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            cpi_transfer_b,
            signer,
        );
        token::transfer(cpi_ctx_b, amount_b)?;
    }

    let clock = Clock::get()?;
    let vault_mut = &mut ctx.accounts.vault;
    vault_mut.in_clmm_position = true;
    vault_mut.tick_lower = tick_lower;
    vault_mut.tick_upper = tick_upper;
    vault_mut.position_nft_mint = ctx.accounts.position_nft_mint.key();

    emit!(PositionOpenedEvent {
        vault: vault_mut.key(),
        tick_lower,
        tick_upper,
        amount_a,
        amount_b,
        position_nft: vault_mut.position_nft_mint,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Week 13: CLMM Position opened! Range: [{}, {}], Deposited A: {}, B: {}",
        tick_lower,
        tick_upper,
        amount_a,
        amount_b
    );

    Ok(())
}
