use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{Mint, Token, TokenAccount};

use crate::state::*;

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
    seed_stage.sol_vault = ctx.accounts.seed_sol_vault.key();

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
    private_stage.sol_vault = ctx.accounts.private_sol_vault.key();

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
    public_stage.sol_vault = ctx.accounts.public_sol_vault.key();

    // Bóvedas de SOL
    let seed_sol_vault = &mut ctx.accounts.seed_sol_vault;
    seed_sol_vault.stage = seed_stage.key();
    seed_sol_vault.bump = ctx.bumps.seed_sol_vault;

    let private_sol_vault = &mut ctx.accounts.private_sol_vault;
    private_sol_vault.stage = private_stage.key();
    private_sol_vault.bump = ctx.bumps.private_sol_vault;

    let public_sol_vault = &mut ctx.accounts.public_sol_vault;
    public_sol_vault.stage = public_stage.key();
    public_sol_vault.bump = ctx.bumps.public_sol_vault;

    msg!("Inicialización global exitosa de Yeshua Escrow!");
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

    // Bóvedas de SOL por cada ronda
    #[account(
        init,
        payer = admin,
        space = 8 + SolVault::LEN,
        seeds = [b"sol-vault", seed_stage.key().as_ref()],
        bump
    )]
    pub seed_sol_vault: Account<'info, SolVault>,

    #[account(
        init,
        payer = admin,
        space = 8 + SolVault::LEN,
        seeds = [b"sol-vault", private_stage.key().as_ref()],
        bump
    )]
    pub private_sol_vault: Account<'info, SolVault>,

    #[account(
        init,
        payer = admin,
        space = 8 + SolVault::LEN,
        seeds = [b"sol-vault", public_stage.key().as_ref()],
        bump
    )]
    pub public_sol_vault: Account<'info, SolVault>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}
