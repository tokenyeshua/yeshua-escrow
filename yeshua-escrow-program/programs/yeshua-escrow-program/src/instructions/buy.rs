use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, Token, TokenAccount, Transfer};
use pyth_solana_receiver_sdk::price_update::{get_feed_id_from_hex, PriceUpdateV2};

use crate::errors::ErrorCode;
use crate::state::*;

pub const FEED_ID: &str = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
pub const MAXIMUM_AGE: u64 = 60; // 1 minute
pub const MAX_CONF_BPS: u128 = 300; // 3% maximum confidence interval width

/// Buy tokens in the Seed stage with USDC
pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Seed stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Seed stage with USDT
pub fn buy_seed_usdt(ctx: Context<BuySeedUsdt>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Seed stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Private stage with USDC
pub fn buy_private_usdc(ctx: Context<BuyPrivateUsdc>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Private stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Private stage with USDT
pub fn buy_private_usdt(ctx: Context<BuyPrivateUsdt>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Private stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Public stage with USDC
pub fn buy_public_usdc(ctx: Context<BuyPublicUsdc>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdc_vault,
        &ctx.accounts.investor_usdc_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Public stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Public stage with USDT
pub fn buy_public_usdt(ctx: Context<BuyPublicUsdt>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.stage_usdt_vault,
        &ctx.accounts.investor_usdt_ata,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.token_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Public stage finished!");
    }
    Ok(())
}

/// Helper to process common token purchase logic
fn purchase_tokens<'info>(
    investor: &Signer<'info>,
    stage: &mut Account<'info, Stage>,
    stage_vault: &Account<'info, TokenAccount>,
    investor_ata: &Account<'info, TokenAccount>,
    investor_registry: &mut Account<'info, InvestorRegistry>,
    investor_registry_bump: u8,
    token_program: &Program<'info, Token>,
    tokens_to_buy: u64,
) -> Result<()> {
    // 1. Validate that stage is active and not finished
    require!(stage.active, ErrorCode::StageNotActive);
    require!(!stage.finished, ErrorCode::StageAlreadyFinished);

    // 2. Validate remaining allocated tokens
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .ok_or(ErrorCode::MathOverflow)?;

    let actual_tokens_to_buy = tokens_to_buy;

    require!(actual_tokens_to_buy > 0, ErrorCode::BuyAmountTooLow);
    require!(
        actual_tokens_to_buy <= remaining_tokens,
        ErrorCode::InsufficientAllocatedTokens
    );

    // 3. Calculate amount of USDC/USDT to pay (with checked_math)
    let amount_payment = (actual_tokens_to_buy as u128)
        .checked_mul(stage.price_usd as u128)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)? as u64;

    // 4. Validate minimum and maximum buy limits
    require!(
        amount_payment >= stage.minimum_buy_usd,
        ErrorCode::BuyAmountTooLow
    );
    require!(
        amount_payment <= stage.maximum_buy_usd,
        ErrorCode::BuyAmountTooHigh
    );

    // 5. Transfer USDC/USDT to stage vault
    let cpi_accounts = Transfer {
        from: investor_ata.to_account_info(),
        to: stage_vault.to_account_info(),
        authority: investor.to_account_info(),
    };
    let cpi_program = token_program.to_account_info();
    let cpi_ctx = CpiContext::new(cpi_program, cpi_accounts);
    anchor_spl::token::transfer(cpi_ctx, amount_payment)?;

    // 6. Increment tokens sold
    stage.tokens_sold = stage
        .tokens_sold
        .checked_add(actual_tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    // 7. If tokens are sold out or remaining allocation is economically unbuyable, mark stage as finished
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .unwrap_or(0);

    let remaining_usd = (remaining_tokens as u128)
        .checked_mul(stage.price_usd as u128)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)? as u64;

    if remaining_tokens == 0 || remaining_usd < stage.minimum_buy_usd {
        stage.finished = true;
        stage.active = false;
    }

    // 8. Update/Initialize investor registry
    investor_registry.investor = investor.key();
    investor_registry.stage = stage.key();
    investor_registry.bump = investor_registry_bump;
    investor_registry.tokens_bought = investor_registry
        .tokens_bought
        .checked_add(actual_tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    msg!(
        "Token purchase successful! Bought: {} YESHUA. Total accumulated for investor: {} YESHUA. USDC/USDT paid: {}",
        actual_tokens_to_buy,
        investor_registry.tokens_bought,
        amount_payment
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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

/// Buy tokens in the Seed stage with SOL
pub fn buy_seed_sol(ctx: Context<BuySeedSol>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.seed_finished = true;
        msg!("Seed stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Private stage with SOL
pub fn buy_private_sol(ctx: Context<BuyPrivateSol>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.private_finished = true;
        msg!("Private stage finished!");
    }
    Ok(())
}

/// Buy tokens in the Public stage with SOL
pub fn buy_public_sol(ctx: Context<BuyPublicSol>, tokens_to_buy: u64) -> Result<()> {
    purchase_tokens_sol(
        &ctx.accounts.investor,
        &mut ctx.accounts.stage,
        &ctx.accounts.sol_vault.to_account_info(),
        &ctx.accounts.price_update,
        &mut ctx.accounts.investor_registry,
        ctx.bumps.investor_registry,
        &ctx.accounts.system_program,
        tokens_to_buy,
    )?;

    if ctx.accounts.stage.finished {
        ctx.accounts.global_state.public_finished = true;
        msg!("Public stage finished!");
    }
    Ok(())
}

/// Helper to calculate required lamports from a USD value with 6 decimals using Pyth Price Feed
pub fn get_lamports_from_usd_value(usd_value: u64, price: i64, exponent: i32) -> Result<u64> {
    require!(price > 0, ErrorCode::MathOverflow);
    let price_u128 = price as u128;
    let usd_value_u128 = usd_value as u128;

    let power = 3_i32.checked_sub(exponent).ok_or(ErrorCode::MathOverflow)?;
    require!(power >= 0, ErrorCode::MathOverflow);

    let multiplier = 10_u128
        .checked_pow(power as u32)
        .ok_or(ErrorCode::MathOverflow)?;

    let amount_lamports_u128 = usd_value_u128
        .checked_mul(multiplier)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(price_u128)
        .ok_or(ErrorCode::MathOverflow)?;

    let amount_lamports =
        u64::try_from(amount_lamports_u128).map_err(|_| ErrorCode::MathOverflow)?;
    Ok(amount_lamports)
}

/// Helper to process common token purchase logic with SOL
fn purchase_tokens_sol<'info>(
    investor: &Signer<'info>,
    stage: &mut Account<'info, Stage>,
    sol_vault: &AccountInfo<'info>,
    price_update: &Account<'info, PriceUpdateV2>,
    investor_registry: &mut Account<'info, InvestorRegistry>,
    investor_registry_bump: u8,
    system_program: &Program<'info, System>,
    tokens_to_buy: u64,
) -> Result<()> {
    // 1. Validate that stage is active and not finished
    require!(stage.active, ErrorCode::StageNotActive);
    require!(!stage.finished, ErrorCode::StageAlreadyFinished);

    // 2. Validate remaining allocated tokens and cap if necessary
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .ok_or(ErrorCode::MathOverflow)?;

    let mut actual_tokens_to_buy = tokens_to_buy;
    if actual_tokens_to_buy > remaining_tokens {
        actual_tokens_to_buy = remaining_tokens;
    }

    require!(actual_tokens_to_buy > 0, ErrorCode::BuyAmountTooLow);

    // 3. Calculate USD amount to pay (with checked_math)
    let amount_payment_usd = (actual_tokens_to_buy as u128)
        .checked_mul(stage.price_usd as u128)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)? as u64;

    // 4. Fetch SOL/USD price from Pyth Network
    let feed_id = get_feed_id_from_hex(FEED_ID)?;
    let price = price_update.get_price_no_older_than(&Clock::get()?, MAXIMUM_AGE, &feed_id)?;

    require!(price.price > 0, ErrorCode::MathOverflow);

    let conf_bps = (price.conf as u128)
        .checked_mul(10_000)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(price.price.unsigned_abs() as u128)
        .ok_or(ErrorCode::MathOverflow)?;
    require!(conf_bps <= MAX_CONF_BPS, ErrorCode::OracleConfidenceTooWide);

    // 5. Convert amount_payment_usd to lamports
    let amount_lamports =
        get_lamports_from_usd_value(amount_payment_usd, price.price, price.exponent)?;

    // 6. Validate minimum and maximum buy limits
    require!(
        amount_payment_usd >= stage.minimum_buy_usd,
        ErrorCode::BuyAmountTooLow
    );
    require!(
        amount_payment_usd <= stage.maximum_buy_usd,
        ErrorCode::BuyAmountTooHigh
    );

    // 7. Transfer SOL from investor to sol_vault account
    let cpi_context = CpiContext::new(
        system_program.to_account_info(),
        anchor_lang::system_program::Transfer {
            from: investor.to_account_info(),
            to: sol_vault.clone(),
        },
    );
    anchor_lang::system_program::transfer(cpi_context, amount_lamports)?;

    // 8. Increment tokens sold
    stage.tokens_sold = stage
        .tokens_sold
        .checked_add(actual_tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    // 9. If tokens are sold out or remaining allocation is economically unbuyable, mark stage as finished
    let remaining_tokens = stage
        .allocated_tokens
        .checked_sub(stage.tokens_sold)
        .unwrap_or(0);

    let remaining_usd = (remaining_tokens as u128)
        .checked_mul(stage.price_usd as u128)
        .ok_or(ErrorCode::MathOverflow)?
        .checked_div(1_000_000_000)
        .ok_or(ErrorCode::MathOverflow)? as u64;

    if remaining_tokens == 0 || remaining_usd < stage.minimum_buy_usd {
        stage.finished = true;
        stage.active = false;
    }

    // 10. Update/Initialize investor registry
    investor_registry.investor = investor.key();
    investor_registry.stage = stage.key();
    investor_registry.bump = investor_registry_bump;
    investor_registry.tokens_bought = investor_registry
        .tokens_bought
        .checked_add(actual_tokens_to_buy)
        .ok_or(ErrorCode::MathOverflow)?;

    msg!(
        "Token purchase with SOL successful! Bought: {} YESHUA. Total accumulated for investor: {} YESHUA. USD paid: {}, Lamports paid: {}",
        actual_tokens_to_buy,
        investor_registry.tokens_bought,
        amount_payment_usd,
        amount_lamports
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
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
        space = 8 + InvestorRegistry::INIT_SPACE,
        seeds = [b"investor-registry", stage.key().as_ref(), investor.key().as_ref()],
        bump
    )]
    pub investor_registry: Box<Account<'info, InvestorRegistry>>,

    pub price_update: Account<'info, PriceUpdateV2>,
    pub system_program: Program<'info, System>,
}
