use anchor_lang::prelude::*;

#[account]
pub struct InvestorRegistry {
    /// Investor wallet address
    pub investor: Pubkey,
    /// Stage of purchase (seed, private, public)
    pub stage: Pubkey,
    /// Total amount of tokens bought in this stage
    pub tokens_bought: u64,
    /// PDA bump
    pub bump: u8,
}

impl InvestorRegistry {
    pub const LEN: usize = 32 + 32 + 8 + 1;
}
