use anchor_lang::prelude::*;

#[error_code]
pub enum ErrorCode {
    #[msg("The presale stage is not active.")]
    StageNotActive,
    #[msg("The presale stage has already finished.")]
    StageAlreadyFinished,
    #[msg("The previous presale stage has not finished.")]
    PreviousStageNotFinished,
    #[msg("The purchase amount is below the minimum allowed.")]
    BuyAmountTooLow,
    #[msg("The purchase amount exceeds the maximum allowed.")]
    BuyAmountTooHigh,
    #[msg("Math operation overflow.")]
    MathOverflow,
    #[msg("Not enough tokens allocated in this stage to complete the purchase.")]
    InsufficientAllocatedTokens,
    #[msg("The payment token mint is invalid.")]
    InvalidMint,
    #[msg("The token account owner is invalid.")]
    InvalidOwner,
    #[msg("The provided vault account does not match the registered vaults for this stage.")]
    InvalidVault,
    #[msg("You are not authorized to perform this administrative action.")]
    Unauthorized,
    #[msg("The presale stage has not finished yet.")]
    StageNotFinished,
    #[msg("Oracle confidence interval is too wide.")]
    OracleConfidenceTooWide,
    #[msg("Only authorized admin can perform this action.")]
    UnauthorizedAdmin,
    #[msg("The provided stage account does not match global state registration.")]
    InvalidStage,
}
