use anchor_lang::prelude::*;

#[account]
#[derive(Default, InitSpace)]
pub struct UserCard {
    /// Owner of this user position card
    pub user: Pubkey,
    /// Vault to which this card belongs
    pub vault: Pubkey,
    /// Total amount of tokens deposited by this user over time
    pub deposited_amount: u64,
    /// Total active share-tokens held by this user
    pub shares: u64,
    /// Timestamp of most recent deposit
    pub last_deposit_timestamp: i64,
    /// Canonical bump seed for this UserCard PDA
    pub bump: u8,
}

impl UserCard {
    pub const SEED_PREFIX: &'static [u8] = b"user-card";
}
