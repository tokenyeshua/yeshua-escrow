use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct Stage {
    #[max_len(10)]
    /// Stage name (e.g., "seed", "private", "public").
    pub name: String, // 4 bytes prefix + 10 bytes content

    /// --- Stats ---
    pub active: bool,
    pub finished: bool,
    pub price_usd: u64, // Token price in USD with 6 decimals (e.g., $0.002 = 2_000 microUSD)
    pub minimum_buy_usd: u64, // Minimum buy limit in USD with 6 decimals
    pub maximum_buy_usd: u64, // Maximum buy limit in USD with 6 decimals
    pub allocated_tokens: u64, // Total allocated tokens (9 decimals)
    pub tokens_sold: u64, // Total tokens sold (9 decimals)

    /// --- Bumps ---
    pub bump: u8,

    /// --- Vault Addresses ---
    pub usdc_vault: Pubkey,
    pub usdt_vault: Pubkey,
    pub sol_vault: Pubkey,
}

#[account]
#[derive(InitSpace)]
pub struct SolVault {
    pub stage: Pubkey,
    pub bump: u8,
}

