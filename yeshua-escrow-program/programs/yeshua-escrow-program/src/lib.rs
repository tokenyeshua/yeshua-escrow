use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount, Transfer};

declare_id!("yQFVPpzC6bmMpsXYqZ3vhhZ7k8HeXJqHgDpUPcKswq5");

#[program]
pub mod yeshua_escrow_program {
    use super::*;

    /// Inicialización global: inicializa el estado maestro y las tres etapas (Seed, Private, Public)
    /// junto con sus respectivas bóvedas para USDC y USDT en una sola transacción.
    pub fn init_global(ctx: Context<InitGlobal>) -> Result<()> {
        let global_state = &mut ctx.accounts.global_state;
        global_state.admin = ctx.accounts.admin.key();
        global_state.yeshua_mint = ctx.accounts.yeshua_mint.key();
        global_state.usdc_mint = ctx.accounts.usdc_mint.key();
        global_state.usdt_mint = ctx.accounts.usdt_mint.key();
        global_state.seed_stage = ctx.accounts.seed_stage.key();
        global_state.private_stage = ctx.accounts.private_stage.key();
        global_state.public_stage = ctx.accounts.public_stage.key();
        global_state.seed_finished = false;
        global_state.private_finished = false;
        global_state.public_finished = false;
        global_state.bump = ctx.bumps.global_state;

        // Configuración Etapa 1: Seed
        let seed_stage = &mut ctx.accounts.seed_stage;
        seed_stage.name = "seed".to_string();
        seed_stage.active = true; // Activa al inicio por defecto
        seed_stage.finished = false;
        seed_stage.price_usd = 2_000; // $0.002 (con 6 decimales de precisión para alinearlo con USDC/USDT)
        seed_stage.minimum_buy_usd = 1_000 * 1_000_000; // Compra mínima $1,000
        seed_stage.maximum_buy_usd = 25_000 * 1_000_000; // Compra máxima $25,000
        seed_stage.allocated_tokens = 44_850_000 * 1_000_000_000; // 44.85M tokens (9 decimales)
        seed_stage.tokens_sold = 0;
        seed_stage.bump = ctx.bumps.seed_stage;
        seed_stage.usdc_vault = ctx.accounts.seed_usdc_vault.key();
        seed_stage.usdt_vault = ctx.accounts.seed_usdt_vault.key();

        // Configuración Etapa 2: Private
        let private_stage = &mut ctx.accounts.private_stage;
        private_stage.name = "private".to_string();
        private_stage.active = false;
        private_stage.finished = false;
        private_stage.price_usd = 4_000; // $0.004
        private_stage.minimum_buy_usd = 250 * 1_000_000; // Compra mínima $250
        private_stage.maximum_buy_usd = 10_000 * 1_000_000; // Compra máxima $10,000
        private_stage.allocated_tokens = 104_650_000 * 1_000_000_000; // 104.65M tokens (9 decimales)
        private_stage.tokens_sold = 0;
        private_stage.bump = ctx.bumps.private_stage;
        private_stage.usdc_vault = ctx.accounts.private_usdc_vault.key();
        private_stage.usdt_vault = ctx.accounts.private_usdt_vault.key();

        // Configuración Etapa 3: Public
        let public_stage = &mut ctx.accounts.public_stage;
        public_stage.name = "public".to_string();
        public_stage.active = false;
        public_stage.finished = false;
        public_stage.price_usd = 6_000; // $0.006
        public_stage.minimum_buy_usd = 50 * 1_000_000; // Compra mínima $50
        public_stage.maximum_buy_usd = 5_000 * 1_000_000; // Compra máxima $5,000
        public_stage.allocated_tokens = 149_500_000 * 1_000_000_000; // 149.50M tokens (9 decimales)
        public_stage.tokens_sold = 0;
        public_stage.bump = ctx.bumps.public_stage;
        public_stage.usdc_vault = ctx.accounts.public_usdc_vault.key();
        public_stage.usdt_vault = ctx.accounts.public_usdt_vault.key();

        msg!("Inicialización global exitosa de Yeshua Escrow!");
        Ok(())
    }

    /// Comprar tokens en la etapa Seed con USDC
    pub fn buy_seed_usdc(ctx: Context<BuySeedUsdc>, amount: u64) -> Result<()> {
        purchase_tokens(
            &ctx.accounts.investor,
            &mut ctx.accounts.stage,
            &ctx.accounts.stage_usdc_vault,
            &ctx.accounts.investor_usdc_ata,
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
            &ctx.accounts.token_program,
            amount,
        )?;

        if ctx.accounts.stage.finished {
            ctx.accounts.global_state.public_finished = true;
            msg!("Etapa Public finalizada!");
        }
        Ok(())
    }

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
}

/// Helper para procesar la lógica común de compra de tokens
fn purchase_tokens<'info>(
    investor: &Signer<'info>,
    stage: &mut Account<'info, Stage>,
    stage_vault: &Account<'info, TokenAccount>,
    investor_ata: &Account<'info, TokenAccount>,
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

    msg!(
        "Compra de tokens exitosa! Comprado: {} YESHUA",
        tokens_to_buy
    );
    Ok(())
}

#[derive(Accounts)]
pub struct InitGlobal<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        init,
        payer = admin,
        space = 8 + GlobalState::LEN,
        seeds = [b"global-state"],
        bump
    )]
    pub global_state: Box<Account<'info, GlobalState>>,

    // PDAs de las tres etapas
    #[account(
        init,
        payer = admin,
        space = 8 + Stage::LEN,
        seeds = [b"stage".as_ref(), b"seed".as_ref()],
        bump
    )]
    pub seed_stage: Box<Account<'info, Stage>>,

    #[account(
        init,
        payer = admin,
        space = 8 + Stage::LEN,
        seeds = [b"stage".as_ref(), b"private".as_ref()],
        bump
    )]
    pub private_stage: Box<Account<'info, Stage>>,

    #[account(
        init,
        payer = admin,
        space = 8 + Stage::LEN,
        seeds = [b"stage".as_ref(), b"public".as_ref()],
        bump
    )]
    pub public_stage: Box<Account<'info, Stage>>,

    // Mints de los tokens
    pub yeshua_mint: Box<Account<'info, Mint>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    pub usdt_mint: Box<Account<'info, Mint>>,

    // Bóvedas de USDC y USDT asociadas a la etapa Seed
    #[account(
        init,
        payer = admin,
        associated_token::mint = usdc_mint,
        associated_token::authority = seed_stage,
    )]
    pub seed_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        associated_token::mint = usdt_mint,
        associated_token::authority = seed_stage,
    )]
    pub seed_usdt_vault: Box<Account<'info, TokenAccount>>,

    // Bóvedas de USDC y USDT asociadas a la etapa Private
    #[account(
        init,
        payer = admin,
        associated_token::mint = usdc_mint,
        associated_token::authority = private_stage,
    )]
    pub private_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        associated_token::mint = usdt_mint,
        associated_token::authority = private_stage,
    )]
    pub private_usdt_vault: Box<Account<'info, TokenAccount>>,

    // Bóvedas de USDC y USDT asociadas a la etapa Public
    #[account(
        init,
        payer = admin,
        associated_token::mint = usdc_mint,
        associated_token::authority = public_stage,
    )]
    pub public_usdc_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        associated_token::mint = usdt_mint,
        associated_token::authority = public_stage,
    )]
    pub public_usdt_vault: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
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
        constraint = usdt_mint.key() == global_state.usdt_mint @ ErrorCode::InvalidMint
    )]
    pub usdt_mint: Box<Account<'info, Mint>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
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

#[account]
pub struct GlobalState {
    pub admin: Pubkey,
    pub yeshua_mint: Pubkey,
    pub usdc_mint: Pubkey,
    pub usdt_mint: Pubkey,
    pub seed_stage: Pubkey,
    pub private_stage: Pubkey,
    pub public_stage: Pubkey,
    pub seed_finished: bool,
    pub private_finished: bool,
    pub public_finished: bool,
    pub bump: u8,
}

impl GlobalState {
    pub const LEN: usize = 32 + 32 + 32 + 32 + 32 + 32 + 32 + 1 + 1 + 1 + 1;
}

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
}

impl Stage {
    pub const LEN: usize = 4 + 10 + 1 + 1 + 8 + 8 + 8 + 8 + 8 + 1 + 32 + 32;
}

#[error_code]
pub enum ErrorCode {
    #[msg("La etapa de preventa no está activa.")]
    StageNotActive,
    #[msg("La etapa de preventa ya ha finalizado.")]
    StageAlreadyFinished,
    #[msg("La etapa de preventa anterior no ha finalizado.")]
    PreviousStageNotFinished,
    #[msg("El monto de compra es menor que el mínimo permitido.")]
    BuyAmountTooLow,
    #[msg("El monto de compra supera el máximo permitido.")]
    BuyAmountTooHigh,
    #[msg("Desbordamiento en operación matemática.")]
    MathOverflow,
    #[msg("No hay suficientes tokens asignados en esta etapa para completar la compra.")]
    InsufficientAllocatedTokens,
    #[msg("El mint del token de pago es inválido.")]
    InvalidMint,
    #[msg("El propietario de la cuenta de token es inválido.")]
    InvalidOwner,
    #[msg("La cuenta de bóveda provista no coincide con las bóvedas registradas para esta etapa.")]
    InvalidVault,
    #[msg("No está autorizado para realizar esta acción administrativa.")]
    Unauthorized,
}
