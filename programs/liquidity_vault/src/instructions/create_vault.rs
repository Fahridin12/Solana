use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount};
use crate::state::VaultState;

#[derive(Accounts)]
pub struct CreateVault<'info> {
    #[account(
        init,
        payer = admin,
        space = 8 + VaultState::INIT_SPACE,
        seeds = [VaultState::SEED_PREFIX, token_a_mint.key().as_ref(), token_b_mint.key().as_ref()],
        bump
    )]
    pub vault: Account<'info, VaultState>,

    /// PDA that owns the token vaults and has mint authority over share_mint
    /// CHECK: Validated via seeds
    #[account(
        seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()],
        bump
    )]
    pub vault_authority: UncheckedAccount<'info>,

    /// Primary token accepted by the vault (Token A)
    pub token_a_mint: Account<'info, Mint>,

    /// Secondary token for the CLMM trading pair (Token B)
    pub token_b_mint: Account<'info, Mint>,

    /// Share-token mint (issued to depositors as receipts)
    /// Authority must be the vault_authority PDA
    #[account(
        init,
        payer = admin,
        mint::decimals = 6,
        mint::authority = vault_authority,
        mint::freeze_authority = vault_authority,
    )]
    pub share_mint: Account<'info, Mint>,

    /// Vault token account holding Token A
    #[account(
        init,
        payer = admin,
        token::mint = token_a_mint,
        token::authority = vault_authority,
    )]
    pub vault_token_a: Account<'info, TokenAccount>,

    /// Vault token account holding Token B
    #[account(
        init,
        payer = admin,
        token::mint = token_b_mint,
        token::authority = vault_authority,
    )]
    pub vault_token_b: Account<'info, TokenAccount>,

    #[account(mut)]
    pub admin: Signer<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub rent: Sysvar<'info, Rent>,
}

pub fn handler(ctx: Context<CreateVault>) -> Result<()> {
    let vault = &mut ctx.accounts.vault;
    vault.admin = ctx.accounts.admin.key();
    vault.token_a_mint = ctx.accounts.token_a_mint.key();
    vault.token_b_mint = ctx.accounts.token_b_mint.key();
    vault.share_mint = ctx.accounts.share_mint.key();
    vault.vault_token_a = ctx.accounts.vault_token_a.key();
    vault.vault_token_b = ctx.accounts.vault_token_b.key();
    vault.total_vault_tokens = 0;
    vault.total_shares = 0;
    vault.in_clmm_position = false;
    vault.tick_lower = 0;
    vault.tick_upper = 0;
    vault.position_nft_mint = Pubkey::default();
    vault.total_fees_earned = 0;
    vault.bump = ctx.bumps.vault;
    vault.vault_auth_bump = ctx.bumps.vault_authority;

    msg!("Week 8: Liquidity Vault created at {}", vault.key());
    msg!("Share Token Mint: {}", vault.share_mint);
    msg!("Vault Authority PDA: {}", ctx.accounts.vault_authority.key());
    Ok(())
}
