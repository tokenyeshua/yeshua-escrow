use anchor_lang::prelude::*;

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
    #[msg("La etapa de preventa aún no ha finalizado.")]
    StageNotFinished,
}
