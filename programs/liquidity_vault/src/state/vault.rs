use crate::errors::VaultError;
use anchor_lang::prelude::*;

#[account]
#[derive(Default, InitSpace)]
pub struct VaultState {
    /// Administrator authorized to swap and manage the CLMM position
    pub admin: Pubkey,
    /// Token accepted for deposits (token_0 of the Raydium pool)
    pub token_a_mint: Pubkey,
    /// Second token of the pair (token_1 of the Raydium pool)
    pub token_b_mint: Pubkey,
    /// Share-token mint (receipt issued to depositors)
    pub share_mint: Pubkey,
    /// Token A reserve owned by the vault authority PDA
    pub vault_token_a: Pubkey,
    /// Token B reserve owned by the vault authority PDA
    pub vault_token_b: Pubkey,
    /// The only Raydium CLMM pool this vault may trade with. Fixed at creation.
    pub pool_state: Pubkey,
    /// Token A held in the reserve (tokens inside the CLMM position are not included)
    pub total_vault_tokens: u64,
    /// Token B held in the reserve (tokens inside the CLMM position are not included)
    pub total_vault_tokens_b: u64,
    /// Total supply of share-tokens
    pub total_shares: u64,
    /// True while funds are placed in a CLMM position
    pub in_clmm_position: bool,
    pub tick_lower: i32,
    pub tick_upper: i32,
    /// Mint of the NFT that represents the Raydium position
    pub position_nft_mint: Pubkey,
    /// Amounts placed into the position when it was opened
    pub position_amount_a: u64,
    pub position_amount_b: u64,
    /// Cumulative trading fees collected
    pub total_fees_earned: u64,
    pub total_fees_earned_b: u64,
    pub bump: u8,
    pub vault_auth_bump: u8,
    pub share_mint_bump: u8,
}

/// a * b / c in u128, rounded down (always in favour of the vault)
fn mul_div(a: u64, b: u64, c: u64) -> Result<u64> {
    let value = (a as u128)
        .checked_mul(b as u128)
        .and_then(|v| v.checked_div(c as u128))
        .ok_or(VaultError::MathOverflow)?;
    u64::try_from(value).map_err(|_| error!(VaultError::MathOverflow))
}

impl VaultState {
    pub const SEED_PREFIX: &'static [u8] = b"liquidity-vault";
    pub const AUTH_PREFIX: &'static [u8] = b"vault-authority";
    pub const SHARE_PREFIX: &'static [u8] = b"share-mint";

    /// First depositor receives 1:1, later ones: amount * total_shares / total_tokens.
    pub fn calculate_deposit_shares(&self, amount: u64) -> Result<u64> {
        if self.total_shares == 0 || self.total_vault_tokens == 0 {
            Ok(amount)
        } else {
            mul_div(amount, self.total_shares, self.total_vault_tokens)
        }
    }

    /// Proportional part of both reserves: shares * reserve / total_shares.
    pub fn calculate_withdrawal(&self, shares: u64) -> Result<(u64, u64)> {
        require!(self.total_shares > 0, VaultError::EmptyVault);
        Ok((
            mul_div(shares, self.total_vault_tokens, self.total_shares)?,
            mul_div(shares, self.total_vault_tokens_b, self.total_shares)?,
        ))
    }

    /// Record a reserve balance change measured before and after a CPI.
    pub fn apply_delta(&mut self, before: (u64, u64), after: (u64, u64)) -> Result<()> {
        let apply = |total: u64, before: u64, after: u64| -> Result<u64> {
            total
                .checked_add(after)
                .and_then(|v| v.checked_sub(before))
                .ok_or_else(|| error!(VaultError::MathOverflow))
        };
        self.total_vault_tokens = apply(self.total_vault_tokens, before.0, after.0)?;
        self.total_vault_tokens_b = apply(self.total_vault_tokens_b, before.1, after.1)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault(a: u64, b: u64, shares: u64) -> VaultState {
        VaultState {
            total_vault_tokens: a,
            total_vault_tokens_b: b,
            total_shares: shares,
            ..Default::default()
        }
    }

    #[test]
    fn first_deposit_is_one_to_one() {
        assert_eq!(vault(0, 0, 0).calculate_deposit_shares(1_000).unwrap(), 1_000);
    }

    #[test]
    fn late_depositor_gets_fewer_shares() {
        // 1000 deposited + 100 earned: one share is worth 1.10
        assert_eq!(vault(1_100, 0, 1_000).calculate_deposit_shares(110).unwrap(), 100);
    }

    #[test]
    fn withdrawal_returns_part_of_both_reserves() {
        assert_eq!(vault(1_210, 0, 1_100).calculate_withdrawal(1_000).unwrap(), (1_100, 0));
        assert_eq!(vault(600, 500, 1_000).calculate_withdrawal(250).unwrap(), (150, 125));
    }

    #[test]
    fn last_withdrawal_leaves_nothing() {
        assert_eq!(vault(777, 333, 991).calculate_withdrawal(991).unwrap(), (777, 333));
    }

    #[test]
    fn rounding_never_favours_the_user() {
        let v = vault(1_000, 0, 3);
        let (out, _) = v.calculate_withdrawal(1).unwrap();
        assert_eq!(out, 333);
    }
}
