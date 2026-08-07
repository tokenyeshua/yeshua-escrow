use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::errors::ErrorCode;
use crate::state::*;

/// Administrative function to manually set a stage's active status
pub fn set_stage_active(ctx: Context<SetStageActive>, active: bool) -> Result<()> {
    let stage = &mut ctx.accounts.stage;
    stage.active = active;
    msg!("Stage {} active set to {}", stage.name, active);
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

/// Administrative function to withdraw SOL from a stage's vault
pub fn withdraw_sol(ctx: Context<WithdrawSol>, amount: u64) -> Result<()> {
    ctx.accounts.sol_vault.sub_lamports(amount)?;
    ctx.accounts.admin.add_lamports(amount)?;

    msg!(
        "Withdrew {} lamports from SOL vault of stage {}",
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

/// Administrative function to withdraw tokens (USDC/USDT) from a finished stage's vault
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
        "Withdrew {} tokens from vault of stage {}",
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

/// Administrative function to manually finalize a stage if it won't sell out completely
pub fn finalize_stage(ctx: Context<FinalizeStage>) -> Result<()> {
    let stage = &mut ctx.accounts.stage;
    let global_state = &mut ctx.accounts.global_state;

    stage.finished = true;
    stage.active = false;

    if stage.key() == global_state.seed_stage {
        global_state.seed_finished = true;
        msg!("Seed stage manually finalized by admin!");
    } else if stage.key() == global_state.private_stage {
        global_state.private_finished = true;
        msg!("Private stage manually finalized by admin!");
    } else if stage.key() == global_state.public_stage {
        global_state.public_finished = true;
        msg!("Public stage manually finalized by admin!");
    } else {
        return Err(ErrorCode::InvalidStage.into());
    }

    Ok(())
}

#[derive(Accounts)]
pub struct FinalizeStage<'info> {
    pub admin: Signer<'info>,

    #[account(
        mut,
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
