use anchor_lang::prelude::*;

declare_id!("HdRjGTzbjheNVLDQtajBEhRcrPb3oryaDhWXP1EFaMeC");

#[program]
pub mod yeshua_escrow_program {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}
