use crate::errors::VaultError;
use crate::state::VaultState;
use anchor_lang::prelude::*;
use anchor_spl::memo::Memo;
use anchor_spl::token::{Mint, Token, TokenAccount};
use anchor_spl::token_2022::Token2022;
use raydium_clmm::cpi;
use raydium_clmm::program::RaydiumClmm;
use raydium_clmm::states::{PersonalPositionState, PoolState};

#[derive(Accounts)]
pub struct CollectFees<'info> {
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

    /// CHECK: PDA that owns the reserves and the position NFT
    #[account(mut, seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()], bump = vault.vault_auth_bump)]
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
    #[account(mut)]
    pub pool_vault_a: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub pool_vault_b: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: verified by Raydium against pool_state
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,

    /// CHECK: verified by Raydium: holds the position NFT, owned by the vault authority
    #[account(mut)]
    pub position_nft_account: UncheckedAccount<'info>,
    #[account(
        mut,
        constraint = personal_position.nft_mint == vault.position_nft_mint @ VaultError::NoActivePosition
    )]
    pub personal_position: Box<Account<'info, PersonalPositionState>>,

    #[account(mut)]
    pub admin: Signer<'info>,
    pub raydium_program: Program<'info, RaydiumClmm>,
    pub token_program: Program<'info, Token>,
    pub token_program_2022: Program<'info, Token2022>,
    pub memo_program: Program<'info, Memo>,
}

#[event]
pub struct FeesCollectedEvent {
    pub vault: Pubkey,
    pub fees_a: u64,
    pub fees_b: u64,
    pub total_fees_earned: u64,
    pub total_fees_earned_b: u64,
    pub timestamp: i64,
}

pub fn handler<'info>(ctx: Context<'info, CollectFees<'info>>) -> Result<()> {
    require!(ctx.accounts.vault.in_clmm_position, VaultError::NoActivePosition);

    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];
    let before = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);

    // Decreasing liquidity by zero makes Raydium pay out the accrued fees only
    let accounts = cpi::accounts::DecreaseLiquidityV2 {
        nft_owner: ctx.accounts.vault_authority.to_account_info(),
        nft_account: ctx.accounts.position_nft_account.to_account_info(),
        personal_position: ctx.accounts.personal_position.to_account_info(),
        pool_state: ctx.accounts.pool_state.to_account_info(),
        // deprecated by Raydium, any account is accepted
        protocol_position: ctx.accounts.pool_state.to_account_info(),
        token_vault_0: ctx.accounts.pool_vault_a.to_account_info(),
        token_vault_1: ctx.accounts.pool_vault_b.to_account_info(),
        tick_array_lower: ctx.accounts.tick_array_lower.to_account_info(),
        tick_array_upper: ctx.accounts.tick_array_upper.to_account_info(),
        recipient_token_account_0: ctx.accounts.vault_token_a.to_account_info(),
        recipient_token_account_1: ctx.accounts.vault_token_b.to_account_info(),
        token_program: ctx.accounts.token_program.to_account_info(),
        token_program_2022: ctx.accounts.token_program_2022.to_account_info(),
        memo_program: ctx.accounts.memo_program.to_account_info(),
        vault_0_mint: ctx.accounts.token_a_mint.to_account_info(),
        vault_1_mint: ctx.accounts.token_b_mint.to_account_info(),
    };
    cpi::decrease_liquidity_v2(
        CpiContext::new_with_signer(ctx.accounts.raydium_program.key(), accounts, signer)
            .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        0,
        0,
        0,
    )?;

    ctx.accounts.vault_token_a.reload()?;
    ctx.accounts.vault_token_b.reload()?;
    let after = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);
    let fees_a = after.0.saturating_sub(before.0);
    let fees_b = after.1.saturating_sub(before.1);

    // Reserves grow while total_shares stays the same, so every share is worth more
    let vault = &mut ctx.accounts.vault;
    vault.apply_delta(before, after)?;
    vault.total_fees_earned = vault.total_fees_earned.checked_add(fees_a).ok_or(VaultError::MathOverflow)?;
    vault.total_fees_earned_b = vault.total_fees_earned_b.checked_add(fees_b).ok_or(VaultError::MathOverflow)?;

    emit!(FeesCollectedEvent {
        vault: vault_key,
        fees_a,
        fees_b,
        total_fees_earned: vault.total_fees_earned,
        total_fees_earned_b: vault.total_fees_earned_b,
        timestamp: Clock::get()?.unix_timestamp,
    });
    msg!("Week 13: fees collected: A {}, B {}", fees_a, fees_b);
    Ok(())
}
