use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount, Transfer};
use pyth_solana_receiver_sdk::price_update::{get_feed_id_from_hex, PriceUpdateV2};

use crate::errors::ErrorCode;
use crate::state::*;

pub const FEED_ID: &str = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
pub const MAXIMUM_AGE: u64 = 60; // 1 min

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

/// Comprar tokens en la etapa Seed con SOL
pub fn buy_seed_sol(ctx: Context<BuySeedSol>, amount_lamports: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        amount_lamports,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Etapa Seed finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Private con SOL
pub fn buy_private_sol(ctx: Context<BuyPrivateSol>, amount_lamports: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        amount_lamports,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Etapa Private finalizada!");
    }
    Ok(())
}

/// Comprar tokens en la etapa Public con SOL
pub fn buy_public_sol(ctx: Context<BuyPublicSol>, amount_lamports: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        amount_lamports,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Etapa Public finalizada!");
    }
    Ok(())
}

/// Helper para calcular el valor de SOL en USD con 6 decimales utilizando Pyth Price Feed
pub fn get_sol_value_in_usd(amount_lamports: u64, price: i64, exponent: i32) -> Result<u64> {
    require!(price > 0, ErrorCode::MathOverflow);
    let price_u128 = price as u128;
    let amount_lamports_u128 = amount_lamports as u128;

    let power = 3_i32.checked_sub(exponent).ok_or(ErrorCode::MathOverflow)?;
    require!(power >= 0, ErrorCode::MathOverflow);

    let divisor = 10_u128
        .checked_pow(power as u32)
        .ok_or(ErrorCode::MathOverflow)?;

    let usd_value_u128 = amount_lamports_u128
        .checked_mul(price_u128)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(divisor)
        .ok_or(ErrorCode::MathOverflow)?;

    let usd_value = u64::try_from(usd_value_u128).map_err(|_| ErrorCode::MathOverflow)?;

    let sol_price_usd_6_dec_u128 = if exponent < 0 {
        let decimals = exponent.unsigned_abs();
        if decimals > 6 {
            let divisor_pow = decimals.checked_sub(6).ok_or(ErrorCode::MathOverflow)?;
            let price_divisor = 10_u128
                .checked_pow(divisor_pow)
                .ok_or(ErrorCode::MathOverflow)?;
            price_u128
                .checked_div(price_divisor)
                .ok_or(ErrorCode::MathOverflow)?
        } else if decimals < 6 {
            let multiplier_pow = 6_u32.checked_sub(decimals).ok_or(ErrorCode::MathOverflow)?;
            let price_multiplier = 10_u128
                .checked_pow(multiplier_pow)
                .ok_or(ErrorCode::MathOverflow)?;
            price_u128
                .checked_mul(price_multiplier)
                .ok_or(ErrorCode::MathOverflow)?
        } else {
            price_u128
        }
    } else {
        let multiplier_pow = 6_i32.checked_add(exponent).ok_or(ErrorCode::MathOverflow)?;
        let price_multiplier = 10_u128
            .checked_pow(multiplier_pow as u32)
            .ok_or(ErrorCode::MathOverflow)?;
        price_u128
            .checked_mul(price_multiplier)
            .ok_or(ErrorCode::MathOverflow)?
    };
    let sol_price_usd_6_dec =
        u64::try_from(sol_price_usd_6_dec_u128).map_err(|_| ErrorCode::MathOverflow)?;

    msg!("SOL/USD Price (6 decimals): {}", sol_price_usd_6_dec);
    msg!("Total USD Value (6 decimals): {}", usd_value);
    Ok(usd_value)
}

/// Helper para procesar la lógica común de compra de tokens con SOL
fn purchase_tokens_sol<'info>(
    investor: &Signer<'info>,
    stage: &mut Account<'info, Stage>,
    sol_vault: &AccountInfo<'info>,
    price_update: &Account<'info, PriceUpdateV2>,
    investor_registry: &mut Account<'info, InvestorRegistry>,
    investor_registry_bump: u8,
    system_program: &Program<'info, System>,
    amount_lamports: u64,
) -> Result<()> {
    // 1. Validar que la etapa esté activa y no finalizada
    require!(stage.active, ErrorCode::StageNotActive);
    require!(!stage.finished, ErrorCode::StageAlreadyFinished);

    // 2. Obtener el precio de SOL/USD desde Pyth Network
    let feed_id = get_feed_id_from_hex(FEED_ID)?;
    let price = price_update.get_price_no_older_than(&Clock::get()?, MAXIMUM_AGE, &feed_id)?;

    // 3. Convertir amount_lamports a su valor equivalente en USD con 6 decimales (microUSD)
    let amount_payment_usd = get_sol_value_in_usd(amount_lamports, price.price, price.exponent)?;

    // 4. Validar límites de compra mínima y máxima
    // Permitir límites de compra mínima más bajos para SOL (e.g. $100 USD para Seed, $50 USD para Private/Public)
    // para dar soporte a montos de inversión más accesibles en SOL y pruebas en devnet.
    let min_limit = if stage.name == "seed" {
        100 * 1_000_000 // $100 USD
    } else if stage.name == "private" {
        50 * 1_000_000 // $50 USD
    } else {
        stage.minimum_buy_usd
    };

    require!(amount_payment_usd >= min_limit, ErrorCode::BuyAmountTooLow);
    require!(
        amount_payment_usd <= stage.maximum_buy_usd,
        ErrorCode::BuyAmountTooHigh
    );

    // 5. Calcular cantidad de tokens $YESHUA a comprar (con checked_math)
    // tokens_to_buy = (amount_payment_usd * 10^9) / stage.price_usd
    let tokens_to_buy = amount_payment_usd
        .checked_mul(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(stage.price_usd)
        .ok_or(ErrorCode::MathOverflow)?;

    // 6. Validar asignación de tokens restante
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(
        tokens_to_buy <= remaining_tokens,
        ErrorCode::InsufficientAllocatedTokens
    );

    // 7. Transferir SOL del inversor a la cuenta sol_vault
    let cpi_context = CpiContext::new(
        system_program.to_account_info(),
        anchor_lang::system_program::Transfer {
            from: investor.to_account_info(),
            to: sol_vault.clone(),
        },
    );
    anchor_lang::system_program::transfer(cpi_context, amount_lamports)?;

    // 8. Incrementar tokens vendidos
    stage.tokens_sold = stage
        .tokens_sold
        .checked_add(tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    // 9. Si se agotan los tokens, marcar la etapa como finalizada
    if stage.tokens_sold >= stage.allocated_tokens {
        stage.finished = true;
    }

    // 10. Actualizar/Inicializar el registro del inversor
    investor_registry.investor = investor.key();
    investor_registry.bump = investor_registry_bump;
    investor_registry.tokens_bought = investor_registry
        .tokens_bought
        .checked_add(tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    msg!(
        "Compra de tokens con SOL exitosa! Comprado: {} YESHUA. Total acumulado para inversor: {} YESHUA. USD pagados: {}",
        tokens_to_buy,
        investor_registry.tokens_bought,
        amount_payment_usd
    );
    Ok(())
}

#[derive(Accounts)]
pub struct BuySeedSol<'info> {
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
        seeds = [b"sol-vault", stage.key().as_ref()],
        bump = sol_vault.bump,
        constraint = sol_vault.key() == stage.sol_vault @ ErrorCode::InvalidVault
    )]
    pub sol_vault: Account<'info, SolVault>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPrivateSol<'info> {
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
        seeds = [b"sol-vault", stage.key().as_ref()],
        bump = sol_vault.bump,
        constraint = sol_vault.key() == stage.sol_vault @ ErrorCode::InvalidVault
    )]
    pub sol_vault: Account<'info, SolVault>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BuyPublicSol<'info> {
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
        seeds = [b"sol-vault", stage.key().as_ref()],
        bump = sol_vault.bump,
        constraint = sol_vault.key() == stage.sol_vault @ ErrorCode::InvalidVault
    )]
    pub sol_vault: Account<'info, SolVault>,

    #[account(
        init_if_needed,
        payer = investor,
        space = 8 + InvestorRegistry::LEN,
        seeds = [b"investor-registry", investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}
