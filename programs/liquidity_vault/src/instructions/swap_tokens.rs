use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::VaultState;

#[derive(Accounts)]
pub struct SwapTokens<'info> {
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

    /// Source token account in the vault (e.g. vault_token_a)
    #[account(
        mut,
        constraint = vault_source_account.owner == vault_authority.key()
    )]
    pub vault_source_account: Account<'info, TokenAccount>,

    /// Destination token account in the vault (e.g. vault_token_b)
    #[account(
        mut,
        constraint = vault_dest_account.owner == vault_authority.key()
    )]
    pub vault_dest_account: Account<'info, TokenAccount>,

    /// Pool source token account
    #[account(mut)]
    pub pool_source_account: Account<'info, TokenAccount>,

    /// Pool destination token account
    #[account(mut)]
    pub pool_dest_account: Account<'info, TokenAccount>,

    pub admin: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct SwapEvent {
    pub vault: Pubkey,
    pub amount_in: u64,
    pub amount_out: u64,
    pub min_amount_out: u64,
    pub timestamp: i64,
}

pub fn handler(
    ctx: Context<SwapTokens>,
    amount_in: u64,
    min_amount_out: u64,
) -> Result<()> {
    require!(amount_in > 0, VaultError::ZeroDepositAmount);

    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::VaultLockedInPosition);

    // Constant product / CLMM simulated swap calculation:
    // Output = (amount_in * 997 * pool_dest_balance) / (pool_source_balance * 1000 + amount_in * 997)
    let pool_source_bal = ctx.accounts.pool_source_account.amount as u128;
    let pool_dest_bal = ctx.accounts.pool_dest_account.amount as u128;

    let amount_in_with_fee = (amount_in as u128)
        .checked_mul(997)
        .ok_or(VaultError::MathOverflow)?;
    let numerator = amount_in_with_fee
        .checked_mul(pool_dest_bal)
        .ok_or(VaultError::MathOverflow)?;
    let denominator = pool_source_bal
        .checked_mul(1000)
        .ok_or(VaultError::MathOverflow)?
        .checked_add(amount_in_with_fee)
        .ok_or(VaultError::MathOverflow)?;

    let calculated_out = (numerator / denominator) as u64;

    // Slippage Protection Check (Week 12 requirement)
    require!(
        calculated_out >= min_amount_out,
        VaultError::SlippageExceeded
    );

    // 1. Vault transfers amount_in to pool (program signs via PDA)
    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    let cpi_transfer_in = Transfer {
        from: ctx.accounts.vault_source_account.to_account_info(),
        to: ctx.accounts.pool_source_account.to_account_info(),
        authority: ctx.accounts.vault_authority.to_account_info(),
    };
    let cpi_ctx_in = CpiContext::new_with_signer(
        ctx.accounts.token_program.to_account_info(),
        cpi_transfer_in,
        signer,
    );
    token::transfer(cpi_ctx_in, amount_in)?;

    // 2. Pool transfers calculated_out to vault destination account
    // (In production this is executed by Raydium CPI; here we simulate the liquidity pool transfer)
    let cpi_transfer_out = Transfer {
        from: ctx.accounts.pool_dest_account.to_account_info(),
        to: ctx.accounts.vault_dest_account.to_account_info(),
        authority: ctx.accounts.admin.to_account_info(),
    };
    let cpi_ctx_out = CpiContext::new(
        ctx.accounts.token_program.to_account_info(),
        cpi_transfer_out,
    );
    token::transfer(cpi_ctx_out, calculated_out)?;

    let clock = Clock::get()?;
    emit!(SwapEvent {
        vault: ctx.accounts.vault.key(),
        amount_in,
        amount_out: calculated_out,
        min_amount_out,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Week 12: Raydium Swap executed! Amount In: {}, Amount Out: {} (min: {})",
        amount_in,
        calculated_out,
        min_amount_out
    );

    Ok(())
}
