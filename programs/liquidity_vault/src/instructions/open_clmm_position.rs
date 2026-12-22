use crate::errors::VaultError;
use crate::state::VaultState;
use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};
use anchor_spl::token_2022::Token2022;
use raydium_clmm::cpi;
use raydium_clmm::program::RaydiumClmm;
use raydium_clmm::states::{PoolState, TickArrayState};

/// Raydium charges account rent to the position payer, which here is the vault PDA.
/// The admin advances this amount and gets the unused part back in the same instruction.
const RENT_ADVANCE: u64 = 200_000_000;

#[derive(Accounts)]
pub struct OpenClmmPosition<'info> {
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

    /// CHECK: PDA that owns the reserves and will own the position NFT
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
    /// CHECK: seeds verified by Raydium
    #[account(mut)]
    pub tick_array_lower: UncheckedAccount<'info>,
    /// CHECK: seeds verified by Raydium
    #[account(mut)]
    pub tick_array_upper: UncheckedAccount<'info>,

    /// New mint for the position NFT, initialized by Raydium
    #[account(mut)]
    pub position_nft_mint: Signer<'info>,
    /// CHECK: NFT account of the vault authority, created by Raydium
    #[account(mut)]
    pub position_nft_account: UncheckedAccount<'info>,
    /// CHECK: created by Raydium
    #[account(mut)]
    pub personal_position: UncheckedAccount<'info>,

    #[account(mut)]
    pub admin: Signer<'info>,
    pub raydium_program: Program<'info, RaydiumClmm>,
    pub rent: Sysvar<'info, Rent>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub token_program_2022: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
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

pub fn handler<'info>(
    ctx: Context<'info, OpenClmmPosition<'info>>,
    tick_lower: i32,
    tick_upper: i32,
    amount_a_max: u64,
    amount_b_max: u64,
    base_a: bool,
) -> Result<()> {
    require!(tick_lower < tick_upper, VaultError::InvalidTickRange);
    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::PositionAlreadyOpen);
    require!(
        amount_a_max <= vault.total_vault_tokens && amount_b_max <= vault.total_vault_tokens_b,
        VaultError::InsufficientReserve
    );

    let before = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);
    let tick_spacing = ctx.accounts.pool_state.load()?.tick_spacing;

    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    advance_rent(&ctx.accounts.vault_authority, &ctx.accounts.admin, &ctx.accounts.system_program)?;

    open_in_raydium(&ctx, signer, tick_lower, tick_upper, tick_spacing, amount_a_max, amount_b_max, base_a)?;

    refund_lamports(
        &ctx.accounts.vault_authority,
        &ctx.accounts.admin,
        &ctx.accounts.system_program,
        signer,
    )?;

    ctx.accounts.vault_token_a.reload()?;
    ctx.accounts.vault_token_b.reload()?;
    let after = (ctx.accounts.vault_token_a.amount, ctx.accounts.vault_token_b.amount);
    let amount_a = before.0.saturating_sub(after.0);
    let amount_b = before.1.saturating_sub(after.1);
    require!(amount_a > 0 || amount_b > 0, VaultError::ZeroSwapAmount);

    let vault = &mut ctx.accounts.vault;
    vault.apply_delta(before, after)?;
    vault.in_clmm_position = true;
    vault.tick_lower = tick_lower;
    vault.tick_upper = tick_upper;
    vault.position_nft_mint = ctx.accounts.position_nft_mint.key();
    vault.position_amount_a = amount_a;
    vault.position_amount_b = amount_b;

    emit!(PositionOpenedEvent {
        vault: vault_key,
        tick_lower,
        tick_upper,
        amount_a,
        amount_b,
        position_nft: vault.position_nft_mint,
        timestamp: Clock::get()?.unix_timestamp,
    });
    msg!("Week 13: position [{}, {}] opened: A {}, B {}", tick_lower, tick_upper, amount_a, amount_b);
    Ok(())
}

// Separate functions keep the handler inside the 4 KB stack frame limit

/// Give the vault authority PDA enough SOL to pay rent for the position accounts
#[inline(never)]
fn advance_rent<'info>(
    vault_authority: &UncheckedAccount<'info>,
    admin: &Signer<'info>,
    system_program: &Program<'info, System>,
) -> Result<()> {
    system_program::transfer(
        CpiContext::new(
            system_program.key(),
            Transfer {
                from: admin.to_account_info(),
                to: vault_authority.to_account_info(),
            },
        ),
        RENT_ADVANCE,
    )
}

/// CPI into Raydium: the vault authority PDA signs as payer and NFT owner
#[inline(never)]
#[allow(clippy::too_many_arguments)]
fn open_in_raydium<'info>(
    ctx: &Context<'info, OpenClmmPosition<'info>>,
    signer: &[&[&[u8]]],
    tick_lower: i32,
    tick_upper: i32,
    tick_spacing: u16,
    amount_a_max: u64,
    amount_b_max: u64,
    base_a: bool,
) -> Result<()> {
    let accounts = cpi::accounts::OpenPositionWithToken22Nft {
        payer: ctx.accounts.vault_authority.to_account_info(),
        position_nft_owner: ctx.accounts.vault_authority.to_account_info(),
        position_nft_mint: ctx.accounts.position_nft_mint.to_account_info(),
        position_nft_account: ctx.accounts.position_nft_account.to_account_info(),
        pool_state: ctx.accounts.pool_state.to_account_info(),
        // deprecated by Raydium, any account is accepted
        protocol_position: ctx.accounts.pool_state.to_account_info(),
        tick_array_lower: ctx.accounts.tick_array_lower.to_account_info(),
        tick_array_upper: ctx.accounts.tick_array_upper.to_account_info(),
        personal_position: ctx.accounts.personal_position.to_account_info(),
        token_account_0: ctx.accounts.vault_token_a.to_account_info(),
        token_account_1: ctx.accounts.vault_token_b.to_account_info(),
        token_vault_0: ctx.accounts.pool_vault_a.to_account_info(),
        token_vault_1: ctx.accounts.pool_vault_b.to_account_info(),
        rent: ctx.accounts.rent.to_account_info(),
        system_program: ctx.accounts.system_program.to_account_info(),
        token_program: ctx.accounts.token_program.to_account_info(),
        associated_token_program: ctx.accounts.associated_token_program.to_account_info(),
        token_program_2022: ctx.accounts.token_program_2022.to_account_info(),
        vault_0_mint: ctx.accounts.token_a_mint.to_account_info(),
        vault_1_mint: ctx.accounts.token_b_mint.to_account_info(),
    };
    // liquidity = 0: Raydium derives it from the max amount of the base token
    cpi::open_position_with_token22_nft(
        CpiContext::new_with_signer(ctx.accounts.raydium_program.key(), accounts, signer)
            .with_remaining_accounts(ctx.remaining_accounts.to_vec()),
        tick_lower,
        tick_upper,
        TickArrayState::get_array_start_index(tick_lower, tick_spacing),
        TickArrayState::get_array_start_index(tick_upper, tick_spacing),
        0,
        amount_a_max,
        amount_b_max,
        false,
        Some(base_a),
    )
}

/// Return all SOL left on the vault authority PDA to the admin
#[inline(never)]
pub fn refund_lamports<'info>(
    vault_authority: &UncheckedAccount<'info>,
    admin: &Signer<'info>,
    system_program: &Program<'info, System>,
    signer: &[&[&[u8]]],
) -> Result<()> {
    let left = vault_authority.lamports();
    if left > 0 {
        system_program::transfer(
            CpiContext::new_with_signer(
                system_program.key(),
                Transfer {
                    from: vault_authority.to_account_info(),
                    to: admin.to_account_info(),
                },
                signer,
            ),
            left,
        )?;
    }
    Ok(())
}
