use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::{UserCard, VaultState};

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(
        mut,
        seeds = [VaultState::SEED_PREFIX, vault.token_a_mint.as_ref(), vault.token_b_mint.as_ref()],
        bump = vault.bump
    )]
    pub vault: Box<Account<'info, VaultState>>,

    /// CHECK: PDA authority of the vault
    #[account(
        seeds = [VaultState::AUTH_PREFIX, vault.key().as_ref()],
        bump = vault.vault_auth_bump
    )]
    pub vault_authority: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [UserCard::SEED_PREFIX, vault.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump,
        has_one = user @ VaultError::Unauthorized
    )]
    pub user_card: Box<Account<'info, UserCard>>,

    /// User's token account to receive withdrawn Token A
    #[account(
        mut,
        constraint = user_token_a.owner == user.key() @ VaultError::Unauthorized,
        constraint = user_token_a.mint == vault.token_a_mint
    )]
    pub user_token_a: Box<Account<'info, TokenAccount>>,

    /// User's token account to receive withdrawn Token B
    #[account(
        mut,
        constraint = user_token_b.owner == user.key() @ VaultError::Unauthorized,
        constraint = user_token_b.mint == vault.token_b_mint
    )]
    pub user_token_b: Box<Account<'info, TokenAccount>>,

    /// Vault's Token A reserve account
    #[account(
        mut,
        address = vault.vault_token_a
    )]
    pub vault_token_a: Box<Account<'info, TokenAccount>>,

    /// Vault's Token B reserve account
    #[account(
        mut,
        address = vault.vault_token_b
    )]
    pub vault_token_b: Box<Account<'info, TokenAccount>>,

    /// Share-token mint
    #[account(
        mut,
        address = vault.share_mint
    )]
    pub share_mint: Box<Account<'info, Mint>>,

    /// User's share-token account to burn shares from
    #[account(
        mut,
        constraint = user_share_account.owner == user.key() @ VaultError::Unauthorized,
        constraint = user_share_account.mint == vault.share_mint
    )]
    pub user_share_account: Box<Account<'info, TokenAccount>>,

    pub user: Signer<'info>,
    pub token_program: Program<'info, Token>,
}

#[event]
pub struct WithdrawEvent {
    pub user: Pubkey,
    pub shares_burned: u64,
    pub tokens_returned: u64,
    pub tokens_b_returned: u64,
    pub total_vault_tokens: u64,
    pub total_shares: u64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<Withdraw>, shares: u64) -> Result<()> {
    require!(shares > 0, VaultError::ZeroWithdrawShares);

    // The share-token itself is the claim, so check the token balance, not the card.
    require!(
        shares <= ctx.accounts.user_share_account.amount,
        VaultError::InsufficientShares
    );

    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::VaultLockedInPosition);

    // Proportional part of both reserves
    let (tokens_to_return, tokens_b_to_return) = vault.calculate_withdrawal(shares)?;

    // 1. Burn user's share-tokens (user signs)
    let cpi_burn_accounts = Burn {
        mint: ctx.accounts.share_mint.to_account_info(),
        from: ctx.accounts.user_share_account.to_account_info(),
        authority: ctx.accounts.user.to_account_info(),
    };
    let cpi_burn_ctx = CpiContext::new(
        ctx.accounts.token_program.key(),
        cpi_burn_accounts,
    );
    token::burn(cpi_burn_ctx, shares)?;

    // 2. Transfer Token A from vault reserve to user (program signs via PDA seeds)
    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    for (from, to, amount) in [
        (
            ctx.accounts.vault_token_a.to_account_info(),
            ctx.accounts.user_token_a.to_account_info(),
            tokens_to_return,
        ),
        (
            ctx.accounts.vault_token_b.to_account_info(),
            ctx.accounts.user_token_b.to_account_info(),
            tokens_b_to_return,
        ),
    ] {
        if amount > 0 {
            let accounts = Transfer {
                from,
                to,
                authority: ctx.accounts.vault_authority.to_account_info(),
            };
            token::transfer(
                CpiContext::new_with_signer(ctx.accounts.token_program.key(), accounts, signer),
                amount,
            )?;
        }
    }

    // 3. Update accounting
    let clock = Clock::get()?;
    let vault_mut = &mut ctx.accounts.vault;
    vault_mut.total_vault_tokens = vault_mut
        .total_vault_tokens
        .checked_sub(tokens_to_return)
        .ok_or(VaultError::MathOverflow)?;
    vault_mut.total_vault_tokens_b = vault_mut
        .total_vault_tokens_b
        .checked_sub(tokens_b_to_return)
        .ok_or(VaultError::MathOverflow)?;
    vault_mut.total_shares = vault_mut
        .total_shares
        .checked_sub(shares)
        .ok_or(VaultError::MathOverflow)?;

    let user_card_mut = &mut ctx.accounts.user_card;
    user_card_mut.shares = user_card_mut.shares.saturating_sub(shares);
    user_card_mut.deposited_amount = user_card_mut.deposited_amount.saturating_sub(tokens_to_return);

    emit!(WithdrawEvent {
        user: ctx.accounts.user.key(),
        shares_burned: shares,
        tokens_returned: tokens_to_return,
        tokens_b_returned: tokens_b_to_return,
        total_vault_tokens: vault_mut.total_vault_tokens,
        total_shares: vault_mut.total_shares,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Week 10: Withdraw successful! User: {}, Shares Burned: {}, Tokens Returned: {}",
        ctx.accounts.user.key(),
        shares,
        tokens_to_return
    );

    Ok(())
}
