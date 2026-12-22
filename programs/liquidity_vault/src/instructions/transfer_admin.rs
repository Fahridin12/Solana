use crate::errors::VaultError;
use crate::state::VaultState;
use anchor_lang::prelude::*;

#[derive(Accounts)]
pub struct TransferAdmin<'info> {
    #[account(mut, has_one = admin @ VaultError::Unauthorized)]
    pub vault: Account<'info, VaultState>,
    pub admin: Signer<'info>,
}

pub fn handler(ctx: Context<TransferAdmin>, new_admin: Pubkey) -> Result<()> {
    ctx.accounts.vault.admin = new_admin;
    msg!("Vault admin transferred to {}", new_admin);
    Ok(())
}
