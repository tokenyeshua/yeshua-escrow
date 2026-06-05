use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("FnAyTo1GPzLPZr82DV9Nc6GAHzTqTXXKgAXAVN6VGRuc");

#[program]
pub mod yeshua_escrow_program {
    use super::*;

    /// Inicialización global: inicializa el estado maestro y las tres etapas (Seed, Private, Public)
    /// junto con sus respectivas bóvedas para USDC y USDT en una sola transacción.
    pub fn init_global(ctx: Context<InitGlobal>) -> Result<()> {
        instructions::init_global(ctx)
    }

    /// Comprar tokens en la etapa Seed con USDC
    pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, amount: u64) -> Result<()> {
        instructions::buy_seed_usdc(ctx, amount)
    }

    /// Comprar tokens en la etapa Seed con USDT
    pub fn buy_seed_usdt(ctx: Context<BuySeedUsdt>, amount: u64) -> Result<()> {
        instructions::buy_seed_usdt(ctx, amount)
    }

    /// Comprar tokens en la etapa Private con USDC
    pub fn buy_private_usdc(ctx: Context<BuyPrivateUsdc>, amount: u64) -> Result<()> {
        instructions::buy_private_usdc(ctx, amount)
    }

    /// Comprar tokens en la etapa Private con USDT
    pub fn buy_private_usdt(ctx: Context<BuyPrivateUsdt>, amount: u64) -> Result<()> {
        instructions::buy_private_usdt(ctx, amount)
    }

    /// Comprar tokens en la etapa Public con USDC
    pub fn buy_public_usdc(ctx: Context<BuyPublicUsdc>, amount: u64) -> Result<()> {
        instructions::buy_public_usdc(ctx, amount)
    }

    /// Comprar tokens en la etapa Public con USDT
    pub fn buy_public_usdt(ctx: Context<BuyPublicUsdt>, amount: u64) -> Result<()> {
        instructions::buy_public_usdt(ctx, amount)
    }

    /// Comprar tokens en la etapa Seed con SOL
    pub fn buy_seed_sol(ctx: Context<BuySeedSol>, amount_lamports: u64) -> Result<()> {
        instructions::buy_seed_sol(ctx, amount_lamports)
    }

    /// Comprar tokens en la etapa Private con SOL
    pub fn buy_private_sol(ctx: Context<BuyPrivateSol>, amount_lamports: u64) -> Result<()> {
        instructions::buy_private_sol(ctx, amount_lamports)
    }

    /// Comprar tokens en la etapa Public con SOL
    pub fn buy_public_sol(ctx: Context<BuyPublicSol>, amount_lamports: u64) -> Result<()> {
        instructions::buy_public_sol(ctx, amount_lamports)
    }

    /// Función administrativa para activar manualmente una etapa
    pub fn set_stage_active(ctx: Context<SetStageActive>, active: bool) -> Result<()> {
        instructions::set_stage_active(ctx, active)
    }

    /// Función administrativa para retirar SOL de la bóveda de una etapa
    pub fn withdraw_sol(ctx: Context<WithdrawSol>, amount: u64) -> Result<()> {
        instructions::withdraw_sol(ctx, amount)
    }

    /// Función administrativa para retirar tokens (USDC/USDT) de la bóveda de una etapa finalizada
    pub fn withdraw_tokens(ctx: Context<WithdrawTokens>, amount: u64) -> Result<()> {
        instructions::withdraw_tokens(ctx, amount)
    }
}
