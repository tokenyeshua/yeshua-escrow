use anchor_lang::prelude::*;

#[account]
pub struct Stage {
    /// Nombre de la etapa (ej. "seed", "private", "public").
    pub name: String, // 4 bytes de prefijo + 10 bytes de contenido

    /// --- Stats ---
    pub active: bool,
    pub finished: bool,
    pub price_usd: u64, // Precio del token en USD con 6 decimales (ej. $0.002 = 2_000 microUSD)
    pub minimum_buy_usd: u64, // Límite mínimo en USD con 6 decimales
    pub maximum_buy_usd: u64, // Límite máximo en USD con 6 decimales
    pub allocated_tokens: u64, // Total de tokens asignados (9 decimales)
    pub tokens_sold: u64, // Total de tokens vendidos (9 decimales)

    /// --- Bumps ---
    pub bump: u8,

    /// --- Vault Addresses ---
    pub usdc_vault: Pubkey,
    pub usdt_vault: Pubkey,
    pub sol_vault: Pubkey,
}

impl Stage {
    pub const LEN: usize = 4 + 10 + 1 + 1 + 8 + 8 + 8 + 8 + 8 + 1 + 32 + 32 + 32;
}

#[account]
pub struct SolVault {
    pub stage: Pubkey,
    pub bump: u8,
}

impl SolVault {
    pub const LEN: usize = 32 + 1;
}
