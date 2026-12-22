use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};
use crate::errors::VaultError;
use crate::state::{UserCard, VaultState};

#[derive(Accounts)]
pub struct Deposit<'info> {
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

    /// User's Token A account (from which tokens are deposited)
    #[account(
        mut,
        constraint = user_token_a.owner == user.key() @ VaultError::Unauthorized,
        constraint = user_token_a.mint == vault.token_a_mint
    )]
    pub user_token_a: Box<Account<'info, TokenAccount>>,

    /// Vault's Token A reserve account
    #[account(
        mut,
        address = vault.vault_token_a
    )]
    pub vault_token_a: Box<Account<'info, TokenAccount>>,

    /// Share-token mint
    #[account(
        mut,
        address = vault.share_mint
    )]
    pub share_mint: Box<Account<'info, Mint>>,

    /// User's token account to receive share-tokens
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
pub struct DepositEvent {
    pub user: Pubkey,
    pub amount_deposited: u64,
    pub shares_minted: u64,
    pub total_vault_tokens: u64,
    pub total_shares: u64,
    pub timestamp: i64,
}

pub fn handler(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    // 1. Prohibit zero deposit (Week 9 requirement)
    require!(amount > 0, VaultError::ZeroDepositAmount);

    let vault = &ctx.accounts.vault;
    require!(!vault.in_clmm_position, VaultError::VaultLockedInPosition);

    // 2. Calculate fair share tokens according to vault rule
    // Shares are priced in Token A only, so Token B must be swapped back first.
    require!(vault.total_vault_tokens_b == 0, VaultError::VaultHoldsTokenB);
    let shares_to_mint = vault.calculate_deposit_shares(amount)?;
    require!(shares_to_mint > 0, VaultError::ZeroSharesMinted);

    // 3. Transfer user tokens into vault (user signs)
    let cpi_transfer_accounts = Transfer {
        from: ctx.accounts.user_token_a.to_account_info(),
        to: ctx.accounts.vault_token_a.to_account_info(),
        authority: ctx.accounts.user.to_account_info(),
    };
    let cpi_transfer_ctx = CpiContext::new(
        ctx.accounts.token_program.key(),
        cpi_transfer_accounts,
    );
    token::transfer(cpi_transfer_ctx, amount)?;

    // 4. Mint share-tokens to user (program signs via PDA seeds)
    let vault_key = ctx.accounts.vault.key();
    let auth_seeds: &[&[u8]] = &[
        VaultState::AUTH_PREFIX,
        vault_key.as_ref(),
        &[ctx.accounts.vault.vault_auth_bump],
    ];
    let signer = &[auth_seeds];

    let cpi_mint_accounts = MintTo {
        mint: ctx.accounts.share_mint.to_account_info(),
        to: ctx.accounts.user_share_account.to_account_info(),
        authority: ctx.accounts.vault_authority.to_account_info(),
    };
    let cpi_mint_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_program.key(),
        cpi_mint_accounts,
        signer,
    );
    token::mint_to(cpi_mint_ctx, shares_to_mint)?;

    // 5. Update state accounting
    let clock = Clock::get()?;
    let vault_mut = &mut ctx.accounts.vault;
    vault_mut.total_vault_tokens = vault_mut
        .total_vault_tokens
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    vault_mut.total_shares = vault_mut
        .total_shares
        .checked_add(shares_to_mint)
        .ok_or(VaultError::MathOverflow)?;

    let user_card = &mut ctx.accounts.user_card;
    user_card.deposited_amount = user_card
        .deposited_amount
        .checked_add(amount)
        .ok_or(VaultError::MathOverflow)?;
    user_card.shares = user_card
        .shares
        .checked_add(shares_to_mint)
        .ok_or(VaultError::MathOverflow)?;
    user_card.last_deposit_timestamp = clock.unix_timestamp;

    emit!(DepositEvent {
        user: ctx.accounts.user.key(),
        amount_deposited: amount,
        shares_minted: shares_to_mint,
        total_vault_tokens: vault_mut.total_vault_tokens,
        total_shares: vault_mut.total_shares,
        timestamp: clock.unix_timestamp,
    });

    msg!(
        "Week 9: Deposit successful! User: {}, Deposited: {}, Shares Issued: {}",
        ctx.accounts.user.key(),
        amount,
        shares_to_mint
    );

    Ok(())
}
