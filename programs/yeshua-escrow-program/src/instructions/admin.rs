use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::errors::ErrorCode;
use crate::state::*;

/// Función administrativa para activar manualmente una etapa
pub fn set_stage_active(ctx: Context<SetStageActive>, active: bool) -> Result<()> {
    let stage = &mut ctx.accounts.stage;
    stage.active = active;
    msg!("Etapa {} active set to {}", stage.name, active);
    Ok(())
}

#[derive(Accounts)]
pub struct SetStageActive<'info> {
    pub admin: Signer<'info>,

    #[account(
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.admin == admin.key() @ ErrorCode::Unauthorized
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), stage.name.as_bytes()],
        bump = stage.bump
    )]
    pub stage: Box<Account<'info, Stage>>,
}

/// Función administrativa para retirar SOL de la bóveda de una etapa
pub fn withdraw_sol(ctx: Context<WithdrawSol>, amount: u64) -> Result<()> {
    ctx.accounts.sol_vault.sub_lamports(amount)?;
    ctx.accounts.admin.add_lamports(amount)?;

    msg!(
        "Retirados {} lamports del SOL vault de la etapa {}",
        amount,
        ctx.accounts.stage.name
    );
    Ok(())
}

#[derive(Accounts)]
pub struct WithdrawSol<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.admin == admin.key() @ ErrorCode::Unauthorized
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        seeds = [b"stage".as_ref(), stage.name.as_bytes()],
        bump = stage.bump
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        seeds = [b"sol-vault", stage.key().as_ref()],
        bump = sol_vault.bump,
        constraint = sol_vault.key() == stage.sol_vault @ ErrorCode::InvalidVault
    )]
    pub sol_vault: Account<'info, SolVault>,

    pub system_program: Program<'info, System>,
}

/// Función administrativa para retirar tokens (USDC/USDT) de la bóveda de una etapa finalizada
pub fn withdraw_tokens(ctx: Context<WithdrawTokens>, amount: u64) -> Result<()> {
    let stage_name = ctx.accounts.stage.name.clone();
    let bump = ctx.accounts.stage.bump;
    let signer_seeds: &[&[&[u8]]] = &[&[b"stage", stage_name.as_bytes(), &[bump]]];

    let cpi_accounts = anchor_spl::token::Transfer {
        from: ctx.accounts.vault.to_account_info(),
        to: ctx.accounts.admin_token_account.to_account_info(),
        authority: ctx.accounts.stage.to_account_info(),
    };
    let cpi_program = ctx.accounts.token_program.to_account_info();
    let cpi_ctx = CpiContext::new_with_signer(cpi_program, cpi_accounts, signer_seeds);
    anchor_spl::token::transfer(cpi_ctx, amount)?;

    msg!(
        "Retirados {} tokens de la bóveda de la etapa {}",
        amount,
        ctx.accounts.stage.name
    );
    Ok(())
}

#[derive(Accounts)]
pub struct WithdrawTokens<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.admin == admin.key() @ ErrorCode::Unauthorized
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        seeds = [b"stage".as_ref(), stage.name.as_bytes()],
        bump = stage.bump,
        constraint = stage.finished == true @ ErrorCode::StageNotFinished
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        constraint = vault.key() == stage.usdc_vault || vault.key() == stage.usdt_vault @ ErrorCode::InvalidVault,
        constraint = vault.mint == mint.key() @ ErrorCode::InvalidMint
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        init_if_needed,
        payer = admin,
        associated_token::mint = mint,
        associated_token::authority = admin,
    )]
    pub admin_token_account: Account<'info, TokenAccount>,

    pub mint: Box<Account<'info, Mint>>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}
