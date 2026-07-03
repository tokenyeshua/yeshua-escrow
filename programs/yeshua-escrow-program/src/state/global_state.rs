use anchor_lang::prelude::*;

#[account]
pub struct GlobalState {
    pub admin: Pubkey,
    pub yeshua_mint: Pubkey,
    pub usdc_mint: Pubkey,
    pub usdt_mint: Pubkey,
    pub seed_stage: Pubkey,
    pub private_stage: Pubkey,
    pub public_stage: Pubkey,
    pub seed_finished: bool,
    pub private_finished: bool,
    pub public_finished: bool,
    pub bump: u8,
}

impl GlobalState {
    pub const LEN: usize = 32 + 32 + 32 + 32 + 32 + 32 + 32 + 1 + 1 + 1 + 1;
}
