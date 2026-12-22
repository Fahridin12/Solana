use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum OrderStatus {
    /// The seller published the order, nobody has paid yet
    Created,
    /// The buyer's money is in escrow, the seller must ship before `deadline`
    Paid,
    /// The parcel is on its way, the buyer must answer before `deadline`
    Shipped,
    /// The buyer reported a problem, the arbiter decides
    Disputed,
    /// Final: the seller was paid
    Completed,
    /// Final: the buyer got the money back
    Refunded,
    /// Final: the seller withdrew the order before payment
    Cancelled,
}

/// One purchase. The terms never change after creation, so the buyer pays for exactly what they saw.
/// PDA seeds: ["order", seller, id]
#[account]
#[derive(InitSpace)]
pub struct Order {
    pub seller: Pubkey,
    /// Default (all zeros) until somebody pays
    pub buyer: Pubkey,
    pub arbiter: Pubkey,
    pub price_mint: Pubkey,
    pub guarantee_mint: Pubkey,
    pub id: u64,
    pub price: u64,
    /// Seller's own tokens that go to the buyer if the seller cheats. May be 0.
    pub guarantee: u64,
    /// Seconds the seller has to ship after payment
    pub ship_time: i64,
    /// Seconds the buyer has to answer after shipping
    pub receive_time: i64,
    /// Unix time when the current stage expires (stages Paid and Shipped)
    pub deadline: i64,
    pub created_at: i64,
    pub status: OrderStatus,
    pub bump: u8,
    #[max_len(100)]
    pub title: String,
    #[max_len(100)]
    pub tracking: String,
}

impl Order {
    pub const SEED: &'static [u8] = b"order";
    /// Holds the buyer's money
    pub const ESCROW_SEED: &'static [u8] = b"escrow";
    /// Holds the seller's guarantee
    pub const GUARANTEE_SEED: &'static [u8] = b"guarantee";
    pub const MAX_TEXT: usize = 100;
    pub const MIN_TIME: i64 = 10;
    pub const MAX_TIME: i64 = 60 * 24 * 60 * 60;

    /// Money is in escrow and the deal is not finished
    pub fn is_open(&self) -> bool {
        matches!(self.status, OrderStatus::Paid | OrderStatus::Shipped | OrderStatus::Disputed)
    }
}
