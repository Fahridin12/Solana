use anchor_lang::prelude::*;

#[error_code]
pub enum DealError {
    #[msg("Price must be greater than zero")]
    ZeroPrice,
    #[msg("Text is empty or too long")]
    BadText,
    #[msg("Time limit is out of range")]
    BadTimeLimit,
    #[msg("Seller, buyer and arbiter must be three different wallets")]
    SameParty,
    #[msg("This wallet is not allowed to do this")]
    WrongSigner,
    #[msg("This action is not available at the current stage of the order")]
    WrongStage,
    #[msg("The time limit has passed")]
    DeadlinePassed,
    #[msg("The time limit has not passed yet")]
    DeadlineNotReached,
    #[msg("Payout account belongs to another wallet")]
    WrongRecipient,
}
