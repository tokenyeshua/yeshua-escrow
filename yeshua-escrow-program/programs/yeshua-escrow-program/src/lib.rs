use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod state;

use instructions::*;

declare_id!("A6w3PfKZX7WZR1YGX1WBEmFv3ovzLBku7aQHR8h3RrYY");

#[program]
pub mod yeshua_escrow_program {
    use super::*;

    /// Global initialization: initializes the master state and the three stages (Seed, Private, Public)
    /// along with their respective vaults for USDC and USDT in a single transaction.
    pub fn init_global(ctx: Context<InitGlobal>) -> Result<()> {
        instructions::init_global(ctx)
    }

    /// Buy tokens in the Seed stage with USDC
    pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_usdc(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Seed stage with USDT
    pub fn buy_seed_usdt(ctx: Context<BuySeedUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_usdt(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Private stage with USDC
    pub fn buy_private_usdc(ctx: Context<BuyPrivateUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_usdc(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Private stage with USDT
    pub fn buy_private_usdt(ctx: Context<BuyPrivateUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_usdt(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Public stage with USDC
    pub fn buy_public_usdc(ctx: Context<BuyPublicUsdc>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_usdc(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Public stage with USDT
    pub fn buy_public_usdt(ctx: Context<BuyPublicUsdt>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_usdt(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Seed stage with SOL
    pub fn buy_seed_sol(ctx: Context<BuySeedSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_seed_sol(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Private stage with SOL
    pub fn buy_private_sol(ctx: Context<BuyPrivateSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_private_sol(ctx, tokens_to_buy)
    }

    /// Buy tokens in the Public stage with SOL
    pub fn buy_public_sol(ctx: Context<BuyPublicSol>, tokens_to_buy: u64) -> Result<()> {
        instructions::buy_public_sol(ctx, tokens_to_buy)
    }

    /// Administrative function to manually set a stage's active status
    pub fn set_stage_active(ctx: Context<SetStageActive>, active: bool) -> Result<()> {
        instructions::set_stage_active(ctx, active)
    }

    /// Administrative function to withdraw SOL from a stage's vault
    pub fn withdraw_sol(ctx: Context<WithdrawSol>, amount: u64) -> Result<()> {
        instructions::withdraw_sol(ctx, amount)
    }

    /// Administrative function to withdraw tokens (USDC/USDT) from a finished stage's vault
    pub fn withdraw_tokens(ctx: Context<WithdrawTokens>, amount: u64) -> Result<()> {
        instructions::withdraw_tokens(ctx, amount)
    }

    /// Administrative function to manually finalize a stage
    pub fn finalize_stage(ctx: Context<FinalizeStage>) -> Result<()> {
        instructions::finalize_stage(ctx)
    }
}
