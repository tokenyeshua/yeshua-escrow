use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount, Transfer};

use crate::errors::ErrorCode;
use crate::state::*;

/// Comprar tokens en la etapa Seed con USDC
pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Etapa Seed finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Seed con USDT
pub fn buy_seed_usdt(ctx: Context<BuySeedUsdt>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Etapa Seed finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Private con USDC
pub fn buy_private_usdc(ctx: Context<BuyPrivateUsdc>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Etapa Private finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Private con USDT
pub fn buy_private_usdt(ctx: Context<BuyPrivateUsdt>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Etapa Private finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Public con USDC
pub fn buy_public_usdc(ctx: Context<BuyPublicUsdc>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Etapa Public finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Public con USDT
pub fn buy_public_usdt(ctx: Context<BuyPublicUsdt>, amount: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        amount,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Etapa Public finalizada!");
    }
    Ok(())
}

/// Helper para procesar la lógica común de compra de tokens
fn purchase_tokens<'info>(
    investor: &Signer<'info>,
    stage: &mut Account<'info, Stage>,
    stage_vault: &Account<'info, TokenAccount>,
    investor_ata: &Account<'info, TokenAccount>,
    investor_registry: &mut Account<'info, InvestorRegistry>,
    investor_registry_bump: u8,
    token_program: &Program<'info, Token>,
    amount_payment: u64,
) -> Result<()> {
    // 1. Validar que la etapa esté activa y no finalizada
    require!(stage.active, ErrorCode::StageNotActive);
    require!(!stage.finished, ErrorCode::StageAlreadyFinished);

    // 2. Validar límites de compra mínima y máxima
    require!(
        amount_payment >= stage.minimum_buy_usd,
        ErrorCode::BuyAmountTooLow
    );
    require!(
        amount_payment <= stage.maximum_buy_usd,
        ErrorCode::BuyAmountTooHigh
    );

    // 3. Calcular cantidad de tokens $YESHUA a comprar (con checked_math)
    // tokens_to_buy = (amount_payment * 10^9) / stage.price_usd
    let tokens_to_buy = amount_payment
        .checked_mul(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(stage.price_usd)
        .ok_or(ErrorCode::MathOverflow)?;

    // 4. Validar asignación de tokens restante
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(
        tokens_to_buy <= remaining_tokens,
        ErrorCode::InsufficientAllocatedTokens
    );

    // 5. Transferir USDC/USDT a la bóveda de la etapa
    let cpi_accounts = Transfer {
        from: investor_ata.to_account_info(),
        to: stage_vault.to_account_info(),
        authority: investor.to_account_info(),
    };
    let cpi_program = token_program.to_account_info();
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
    anchor_spl::token::transfer(cpi_ctx, amount_payment)?;

    // 6. Incrementar tokens vendidos
    stage.tokens_sold = stage
        .tokens_sold
        .checked_add(tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    // 7. Si se agotan los tokens, marcar la etapa como finalizada
    if stage.tokens_sold >= stage.allocated_tokens {
        stage.finished = true;
    }

    // 8. Actualizar/Inicializar el registro del inversor
    investor_registry.investor = investor.key();
    investor_registry.bump = investor_registry_bump;
    investor_registry.tokens_bought = investor_registry
        .tokens_bought
        .checked_add(tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    msg!(
        "Compra de tokens exitosa! Comprado: {} YESHUA. Total acumulado para inversor: {} YESHUA",
        tokens_to_buy,
        investor_registry.tokens_bought
    );
    Ok(())
}

#[derive(Accounts)]
pub struct BuySeedUsdc<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"seed".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = stage,
        constraint = stage_usdc_vault.key() == stage.usdc_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdc_ata.mint == usdc_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdc_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdc_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdc_mint.key() == global_state.usdc_mint @ ErrorCode::InvalidMint
    )]
    pub usdc_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuySeedUsdt<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"seed".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdt_mint,
        associated_token::authority = stage,
        constraint = stage_usdt_vault.key() == stage.usdt_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdt_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdt_ata.mint == usdt_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdt_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdt_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdt_mint.key() == global_state.usdt_mint @ ErrorCode::InvalidMint
    )]
    pub usdt_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPrivateUsdc<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.seed_finished == true @ ErrorCode::PreviousStageNotFinished
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"private".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = stage,
        constraint = stage_usdc_vault.key() == stage.usdc_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdc_ata.mint == usdc_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdc_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdc_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdc_mint.key() == global_state.usdc_mint @ ErrorCode::InvalidMint
    )]
    pub usdc_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPrivateUsdt<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.seed_finished == true @ ErrorCode::PreviousStageNotFinished
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"private".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdt_mint,
        associated_token::authority = stage,
        constraint = stage_usdt_vault.key() == stage.usdt_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdt_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdt_ata.mint == usdt_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdt_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdt_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdt_mint.key() == global_state.usdt_mint @ ErrorCode::InvalidMint
    )]
    pub usdt_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPublicUsdc<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.private_finished == true @ ErrorCode::PreviousStageNotFinished
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"public".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdc_mint,
        associated_token::authority = stage,
        constraint = stage_usdc_vault.key() == stage.usdc_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdc_ata.mint == usdc_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdc_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdc_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdc_mint.key() == global_state.usdc_mint @ ErrorCode::InvalidMint
    )]
    pub usdc_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPublicUsdt<'info> {
    #[account(mut)]
    pub investor: Signer<'info>,

    #[account(
        mut,
        seeds = [b"global-state"],
        bump = global_state.bump,
        constraint = global_state.private_finished == true @ ErrorCode::PreviousStageNotFinished
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    #[account(
        mut,
        seeds = [b"stage".as_ref(), b"public".as_ref()],
        bump = stage.bump,
        constraint = stage.active == true @ ErrorCode::StageNotActive,
        constraint = stage.finished == false @ ErrorCode::StageAlreadyFinished,
    )]
    pub stage: Box<Account<'info, Stage>>,

    #[account(
        mut,
        associated_token::mint = usdt_mint,
        associated_token::authority = stage,
        constraint = stage_usdt_vault.key() == stage.usdt_vault @ ErrorCode::InvalidVault
    )]
    pub stage_usdt_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        constraint = investor_usdt_ata.mint == usdt_mint.key() @ ErrorCode::InvalidMint,
        constraint = investor_usdt_ata.owner == investor.key() @ ErrorCode::InvalidOwner
    )]
    pub investor_usdt_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    #[account(
        constraint = usdt_mint.key() == global_state.usdt_mint @ ErrorCode::InvalidMint
    )]
    pub usdt_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}
