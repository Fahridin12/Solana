use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::VaultState;

#[derive(Accounts)]
pub struct CollectFees<'info> {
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

    /// Pool fee reserve account sending accrued fees to vault
    #[account(mut)]
    pub pool_fee_vault_a: Account<'info, TokenAccount>,

    pub admin: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct FeesCollectedEvent {
    pub vault: Pubkey,
    pub fees_collected: u64,
    pub total_fees_earned: u64,
    pub new_total_vault_tokens: u64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<CollectFees>, fee_amount: u64) -> Result<()> {
    let vault = &ctx.accounts.vault;
    require!(vault.in_clmm_position, VaultError::NoActivePosition);

    if fee_amount > 0 {
        // Transfer earned fees from pool reserve to vault
        let cpi_accounts = Transfer {
            from: ctx.accounts.pool_fee_vault_a.to_account_info(),
            to: ctx.accounts.vault_token_a.to_account_info(),
            authority: ctx.accounts.admin.to_account_info(),
        };
        let cpi_ctx = CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            cpi_accounts,
        );
        token::transfer(cpi_ctx, fee_amount)?;

        // Increase total_vault_tokens without increasing total_shares:
        // Result: share price (vault_tokens / shares) increases, generating yield for users!
        let clock = Clock::get()?;
        let vault_mut = &mut ctx.accounts.vault;
        vault_mut.total_vault_tokens = vault_mut
            .total_vault_tokens
            .checked_add(fee_amount)
            .ok_or(VaultError::MathOverflow)?;
        vault_mut.total_fees_earned = vault_mut
            .total_fees_earned
            .checked_add(fee_amount)
            .ok_or(VaultError::MathOverflow)?;

        emit!(FeesCollectedEvent {
            vault: vault_mut.key(),
            fees_collected: fee_amount,
            total_fees_earned: vault_mut.total_fees_earned,
            new_total_vault_tokens: vault_mut.total_vault_tokens,
            timestamp: clock.unix_timestamp,
        });

        msg!(
            "Week 13: Fees collected: {} tokens! Total fees: {}. Share value increased!",
            fee_amount,
            vault_mut.total_fees_earned
        );
    }

    Ok(())
}
