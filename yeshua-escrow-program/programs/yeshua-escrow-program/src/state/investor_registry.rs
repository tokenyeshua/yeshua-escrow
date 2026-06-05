use anchor_lang::prelude::*;

#[account]
pub struct InvestorRegistry {
    /// Wallet del inversor
    pub investor: Pubkey,
    /// Etapa de la compra (seed, private, public)
    pub stage: Pubkey,
    /// Cantidad total de tokens comprados en esta ronda
    pub tokens_bought: u64,
    /// Bump de la PDA
    pub bump: u8,
}

impl InvestorRegistry {
    pub const LEN: usize = 32 + 32 + 8 + 1;
}
