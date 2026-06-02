use anchor_lang::prelude::*;

use crate::errors::ErrorCode;
use crate::state::*;

/// Función administrativa para activar manualmente una etapa
pub fn set_stage_active(ctx: Context<SetStageActive>, active: bool) -> Result<()> {
    let stage = &mut ctx.accounts.stage;
    stage.active = active;
    msg!("Etapa {} active set to {}", stage.name, active);
    Ok(())
}

/// Función administrativa para finalizar manualmente una etapa y actualizar GlobalState
pub fn set_stage_finished(ctx: Context<SetStageFinished>, finished: bool) -> Result<()> {
    let stage = &mut ctx.accounts.stage;
    let global_state = &mut ctx.accounts.global_state;
    stage.finished = finished;

    if stage.name == "seed" {
        global_state.seed_finished = finished;
    } else if stage.name == "private" {
        global_state.private_finished = finished;
    } else if stage.name == "public" {
        global_state.public_finished = finished;
    }

    msg!("Etapa {} finished set to {}", stage.name, finished);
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

#[derive(Accounts)]
pub struct SetStageFinished<'info> {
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
