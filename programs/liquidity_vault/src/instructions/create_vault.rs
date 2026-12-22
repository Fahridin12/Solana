use crate::errors::VaultError;
use crate::state::VaultState;
use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};
use raydium_clmm::states::PoolState;

#[derive(Accounts)]
pub struct CreateVault<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + VaultState::INIT_SPACE,
        seeds = [VaultState::SEED_PREFIX, token_a_mint.key().as_ref(), token_b_mint.key().as_ref()],
        bump
    )]
    pub vault: Box<Account<'info, VaultState>>,

    /// CHECK: PDA that owns the reserves and signs CPIs. Validated via seeds.
    #[account(seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()], bump)]
    pub vault_authority: UncheckedAccount<'info>,

    pub token_a_mint: Box<Account<'info, Mint>>,
    pub token_b_mint: Box<Account<'info, Mint>>,

    /// Raydium pool for this pair. AccountLoader also checks that Raydium owns the account.
    #[account(
        constraint = pool_state.load()?.token_mint_0 == token_a_mint.key() @ VaultError::InvalidPool,
        constraint = pool_state.load()?.token_mint_1 == token_b_mint.key() @ VaultError::InvalidPool,
    )]
    pub pool_state: AccountLoader<'info, PoolState>,

    /// Only the program can mint: the authority is a PDA
    #[account(
        init,
        payer = admin,
        seeds = [VaultState::SHARE_PREFIX, vault.key().as_ref()],
        bump,
        mint::decimals = token_a_mint.decimals,
        mint::authority = vault_authority,
    )]
    pub share_mint: Box<Account<'info, Mint>>,

    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = token_a_mint,
        associated_token::authority = vault_authority,
    )]
    pub vault_token_a: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = token_b_mint,
        associated_token::authority = vault_authority,
    )]
    pub vault_token_b: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub admin: Signer<'info>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

pub fn handler(ctx: Context<CreateVault>) -> Result<()> {
    let vault = &mut ctx.accounts.vault;
    vault.admin = ctx.accounts.admin.key();
    vault.token_a_mint = ctx.accounts.token_a_mint.key();
    vault.token_b_mint = ctx.accounts.token_b_mint.key();
    vault.share_mint = ctx.accounts.share_mint.key();
    vault.vault_token_a = ctx.accounts.vault_token_a.key();
    vault.vault_token_b = ctx.accounts.vault_token_b.key();
    vault.pool_state = ctx.accounts.pool_state.key();
    vault.bump = ctx.bumps.vault;
    vault.vault_auth_bump = ctx.bumps.vault_authority;
    vault.share_mint_bump = ctx.bumps.share_mint;

    msg!("Week 8: Liquidity Vault created at {}", vault.key());
    Ok(())
}
