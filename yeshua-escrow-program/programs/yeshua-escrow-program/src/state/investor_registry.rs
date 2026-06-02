use anchor_lang::prelude::*;

#[account]
pub struct InvestorRegistry {
    /// Wallet del inversor
    pub investor: Pubkey,
    /// Cantidad total de tokens comprados acumulados
    pub tokens_bought: u64,
    /// Bump de la PDA
    pub bump: u8,
}

impl InvestorRegistry {
    pub const LEN: usize = 32 + 8 + 1;
}
