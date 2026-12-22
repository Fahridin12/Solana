use crate::errors::VaultError;
use crate::state::VaultState;
use anchor_lang::prelude::*;
use anchor_spl::memo::Memo;
use anchor_spl::token::{Mint, Token, TokenAccount};
use anchor_spl::token_2022::Token2022;
use raydium_clmm::cpi;
use raydium_clmm::program::RaydiumClmm;
use raydium_clmm::states::PoolState;

#[derive(Accounts)]
pub struct SwapTokens<'info> {
    #[account(
        mut,
        has_one = admin @ VaultError::Unauthorized,
        has_one = pool_state @ VaultError::InvalidPool,
        has_one = vault_token_a,
        has_one = vault_token_b,
        has_one = token_a_mint,
        has_one = token_b_mint,
    )]
    pub vault: Box<Account<'info, VaultState>>,

    /// CHECK: PDA that owns the reserves and signs the swap
    #[account(seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()], bump = vault.vault_auth_bump)]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(mut)]
    pub vault_token_a: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub vault_token_b: Box<Account<'info, TokenAccount>>,
    pub token_a_mint: Box<Account<'info, Mint>>,
    pub token_b_mint: Box<Account<'info, Mint>>,

    #[account(mut)]
    pub pool_state: AccountLoader<'info, PoolState>,
    /// CHECK: verified by Raydium against pool_state
    pub amm_config: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub pool_vault_a: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub pool_vault_b: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub observation_state: UncheckedAccount<'info>,

    pub admin: Signer<'info>,
    pub raydium_program: Program<'info, RaydiumClmm>,
    pub token_program: Program<'info, Token>,
    pub token_program_2022: Program<'info, Token2022>,
    pub memo_program: Program<'info, Memo>,
    // remaining accounts: tick arrays the swap passes through
}

#[event]
pub struct SwapEvent {
    pub vault: Pubkey,
    pub a_to_b: bool,
    pub amount_in: u64,
    pub amount_out: u64,
    pub min_amount_out: u64,
    pub timestamp: i64,
}

pub fn handler<'info>(
    ctx: Context<'info, SwapTokens<'info>>,
    amount_in: u64,
    min_amount_out: u64,
    a_to_b: bool,
) -> Result<()> {
    // A zero minimum would switch slippage protection off
    require!(amount_in > 0 && min_amount_out > 0, VaultError::ZeroSwapAmount);
    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::VaultLockedInPosition);
    let reserve = if a_to_b { vault.total_vault_tokens } else { vault.total_vault_tokens_b };
    require!(amount_in <= reserve, VaultError::InsufficientReserve);

    let before = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);

    let a = (
        ctx.accounts.vault_token_a.to_account_info(),
        ctx.accounts.pool_vault_a.to_account_info(),
        ctx.accounts.token_a_mint.to_account_info(),
    );
    let b = (
        ctx.accounts.vault_token_b.to_account_info(),
        ctx.accounts.pool_vault_b.to_account_info(),
        ctx.accounts.token_b_mint.to_account_info(),
    );
    let (input, output) = if a_to_b { (a, b) } else { (b, a) };

    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    let accounts = cpi::accounts::SwapSingleV2 {
        payer: ctx.accounts.vault_authority.to_account_info(),
        amm_config: ctx.accounts.amm_config.to_account_info(),
        pool_state: ctx.accounts.pool_state.to_account_info(),
        input_token_account: input.0,
        output_token_account: output.0,
        input_vault: input.1,
        output_vault: output.1,
        observation_state: ctx.accounts.observation_state.to_account_info(),
        token_program: ctx.accounts.token_program.to_account_info(),
        token_program_2022: ctx.accounts.token_program_2022.to_account_info(),
        memo_program: ctx.accounts.memo_program.to_account_info(),
        input_vault_mint: input.2,
        output_vault_mint: output.2,
    };
    // Raydium reverts the whole transaction if the output is below min_amount_out
    cpi::swap_v2(
        CpiContext::new_with_signer(ctx.accounts.raydium_program.key(), accounts, signer)
            .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        amount_in,
        min_amount_out,
        0,
        true,
    )?;

    ctx.accounts.vault_token_a.reload()?;
    ctx.accounts.vault_token_b.reload()?;
    let after = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);
    let amount_out = if a_to_b { after.1.saturating_sub(before.1) } else { after.0.saturating_sub(before.0) };
    require!(amount_out >= min_amount_out, VaultError::SlippageExceeded);
    ctx.accounts.vault.apply_delta(before, after)?;

    emit!(SwapEvent {
        vault: vault_key,
        a_to_b,
        amount_in,
        amount_out,
        min_amount_out,
        timestamp: Clock::get()?.unix_timestamp,
    });
    msg!("Week 12: Raydium swap: in {}, out {} (min {})", amount_in, amount_out, min_amount_out);
    Ok(())
}
