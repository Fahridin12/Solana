use anchor_lang::prelude::*;

#[account]
#[derive(Default, InitSpace)]
pub struct VaultState {
    /// Administrator authorized to manage CLMM positions & swaps
    pub admin: Pubkey,
    /// Primary accepted token (Token A, e.g. SOL / USDe)
    pub token_a_mint: Pubkey,
    /// Secondary token for CLMM pair (Token B, e.g. USDC)
    pub token_b_mint: Pubkey,
    /// Share-token mint (receipt token issued to depositors)
    pub share_mint: Pubkey,
    /// Token A reserve vault owned by Vault Authority PDA
    pub vault_token_a: Pubkey,
    /// Token B reserve vault owned by Vault Authority PDA
    pub vault_token_b: Pubkey,
    /// Total balance of underlying Token A represented in the vault
    pub total_vault_tokens: u64,
    /// Total supply of share-tokens issued to depositors
    pub total_shares: u64,
    /// Flag indicating if funds are currently active in CLMM position
    pub in_clmm_position: bool,
    /// Lower tick bound for active CLMM position
    pub tick_lower: i32,
    /// Upper tick bound for active CLMM position
    pub tick_upper: i32,
    /// NFT mint address representing active Raydium CLMM position
    pub position_nft_mint: Pubkey,
    /// Cumulative trading fees earned by the vault
    pub total_fees_earned: u64,
    /// Canonical bump for this VaultState account
    pub bump: u8,
    /// Canonical bump for the Vault Authority PDA
    pub vault_auth_bump: u8,
}

impl VaultState {
    pub const SEED_PREFIX: &'static [u8] = b"liquidity-vault";
    pub const AUTH_PREFIX: &'static [u8] = b"vault-authority";

    /// Calculate shares to issue on deposit
    /// First depositor receives 1:1, subsequent depositors receive proportional shares
    pub fn calculate_deposit_shares(&self, amount: u64) -> Result<u64> {
        if self.total_shares == 0 || self.total_vault_tokens == 0 {
            Ok(amount)
        } else {
            let shares = (amount as u128)
                .checked_mul(self.total_shares as u128)
                .ok_or(crate::errors::VaultError::MathOverflow)?
                .checked_div(self.total_vault_tokens as u128)
                .ok_or(crate::errors::VaultError::MathOverflow)? as u64;
            Ok(shares)
        }
    }

    /// Calculate tokens to return on withdrawal
    pub fn calculate_withdrawal_tokens(&self, shares: u64) -> Result<u64> {
        require!(self.total_shares > 0, crate::errors::VaultError::EmptyVault);
        let tokens = (shares as u128)
            .checked_mul(self.total_vault_tokens as u128)
            .ok_or(crate::errors::VaultError::MathOverflow)?
            .checked_div(self.total_shares as u128)
            .ok_or(crate::errors::VaultError::MathOverflow)? as u64;
        Ok(tokens)
    }
}
