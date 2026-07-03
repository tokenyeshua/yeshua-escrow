use anchor_lang::prelude::*;

pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("A6w3PfKZX7WZR1YGX1WBEmFv3ovzLBku7aQHR8h3RrYY");

#[program]
pub mod yeshua_escrow_program {
    use super::*;

    /// Inicialización global: inicializa el estado maestro y las tres etapas (Seed, Private, Public)
    /// junto con sus respectivas bóvedas para USDC y USDT en una sola transacción.
    pub fn init_global(ctx: Context<InitGlobal>) -> Result<()> {
        instructions::init_global(ctx)
    }

    /// Comprar tokens en la etapa Seed con USDC
    pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_usdc(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Seed con USDT
    pub fn buy_seed_usdt(ctx: Context<BuySeedUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_usdt(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Private con USDC
    pub fn buy_private_usdc(ctx: Context<BuyPrivateUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_usdc(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Private con USDT
    pub fn buy_private_usdt(ctx: Context<BuyPrivateUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_usdt(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Public con USDC
    pub fn buy_public_usdc(ctx: Context<BuyPublicUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_usdc(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Public con USDT
    pub fn buy_public_usdt(ctx: Context<BuyPublicUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_usdt(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Seed con SOL
    pub fn buy_seed_sol(ctx: Context<BuySeedSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_sol(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Private con SOL
    pub fn buy_private_sol(ctx: Context<BuyPrivateSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_sol(ctx, tokens_to_buy)
    }

    /// Comprar tokens en la etapa Public con SOL
    pub fn buy_public_sol(ctx: Context<BuyPublicSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_sol(ctx, tokens_to_buy)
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
