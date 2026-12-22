use anchor_lang::prelude::*;

#[error_code]
pub enum VaultError {
    #[msg("Deposit amount must be greater than zero")]
    ZeroDepositAmount,
    #[msg("Withdraw shares amount must be greater than zero")]
    ZeroWithdrawShares,
    #[msg("User does not have enough share-tokens to withdraw")]
    InsufficientShares,
    #[msg("Vault is locked: funds are active in CLMM position. Position must be closed first")]
    VaultLockedInPosition,
    #[msg("Unauthorized: only the vault administrator can perform this action")]
    Unauthorized,
    #[msg("Numerical overflow in financial calculation")]
    MathOverflow,
    #[msg("Vault is empty or has zero total shares")]
    EmptyVault,
    #[msg("Slippage tolerance exceeded")]
    SlippageExceeded,
    #[msg("Invalid tick range: tick_lower must be less than tick_upper")]
    InvalidTickRange,
    #[msg("A CLMM position is already open for this vault")]
    PositionAlreadyOpen,
    #[msg("No active CLMM position found to close or collect fees from")]
    NoActivePosition,
    #[msg("Raydium pool does not match the vault")]
    InvalidPool,
    #[msg("Vault holds Token B: swap it back to Token A before accepting deposits")]
    VaultHoldsTokenB,
    #[msg("Deposit is too small to receive a share")]
    ZeroSharesMinted,
    #[msg("Swap amount and minimum output must be greater than zero")]
    ZeroSwapAmount,
    #[msg("Vault reserve is not large enough")]
    InsufficientReserve,
}
