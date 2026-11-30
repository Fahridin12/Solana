use anchor_lang::prelude::*;
use crate::state::{UserCard, VaultState};

#[derive(Accounts)]
pub struct OpenPosition<'info> {
    #[account(
        init,
        payer = user,
        space = 8 + UserCard::INIT_SPACE,
        seeds = [UserCard::SEED_PREFIX, vault.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub user_card: Account<'info, UserCard>,

    pub vault: Account<'info, VaultState>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<OpenPosition>) -> Result<()> {
    let clock = Clock::get()?;
    let card = &mut ctx.accounts.user_card;
    card.user = ctx.accounts.user.key();
    card.vault = ctx.accounts.vault.key();
    card.deposited_amount = 0;
    card.shares = 0;
    card.last_deposit_timestamp = clock.unix_timestamp;
    card.bump = ctx.bumps.user_card;

    msg!("Week 8: User Card PDA initialized for user: {}", card.user);
    Ok(())
}
