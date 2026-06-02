import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "../target/types/yeshua_escrow_program";
import { PublicKey, Keypair, SystemProgram, ComputeBudgetProgram } from "@solana/web3.js";
import {
  createMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID
} from "@solana/spl-token";
import { expect } from "chai";

describe("yeshua-escrow-program", () => {
  // Configurar el provider
  anchor.setProvider(anchor.AnchorProvider.env());

  const provider = anchor.AnchorProvider.env();
  const program = anchor.workspace.YeshuaEscrowProgram as Program<YeshuaEscrowProgram>;
  const admin = (provider.wallet as anchor.Wallet).payer;

  let yeshuaMint: PublicKey;
  let usdcMint: PublicKey;
  let usdtMint: PublicKey;

  // PDAs
  let globalStatePda: PublicKey;
  let seedStagePda: PublicKey;
  let privateStagePda: PublicKey;
  let publicStagePda: PublicKey;
  let investorRegistryPda: PublicKey;

  // Vaults (ATAs)
  let seedUsdcVault: PublicKey;
  let seedUsdtVault: PublicKey;
  let privateUsdcVault: PublicKey;
  let privateUsdtVault: PublicKey;
  let publicUsdcVault: PublicKey;
  let publicUsdtVault: PublicKey;

  // Inversor de prueba
  const investor = Keypair.generate();
  let investorUsdcAta: PublicKey;
  let investorUsdtAta: PublicKey;

  before(async () => {
    // Enviar 0.01 SOL desde la wallet de admin (dev) al inversor de prueba para pagar tasas y rent
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports: 0.01 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // 1. Crear mints de prueba para YESHUA, USDC y USDT
    yeshuaMint = await createMint(
      provider.connection,
      admin,
      admin.publicKey,
      null,
      9
    );

    usdcMint = await createMint(
      provider.connection,
      admin,
      admin.publicKey,
      null,
      6
    );

    usdtMint = await createMint(
      provider.connection,
      admin,
      admin.publicKey,
      null,
      6
    );

    // 2. Derivar las PDAs del estado global y de las etapas
    [globalStatePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("global-state")],
      program.programId
    );

    [seedStagePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("stage"), Buffer.from("seed")],
      program.programId
    );

    [privateStagePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("stage"), Buffer.from("private")],
      program.programId
    );

    [publicStagePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("stage"), Buffer.from("public")],
      program.programId
    );

    [investorRegistryPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("investor-registry"), investor.publicKey.toBuffer()],
      program.programId
    );

    // 3. Derivar las direcciones de las bóvedas USDC y USDT de cada etapa (ATAs de la Stage PDA)
    seedUsdcVault = await getAssociatedTokenAddress(usdcMint, seedStagePda, true);
    seedUsdtVault = await getAssociatedTokenAddress(usdtMint, seedStagePda, true);

    privateUsdcVault = await getAssociatedTokenAddress(usdcMint, privateStagePda, true);
    privateUsdtVault = await getAssociatedTokenAddress(usdtMint, privateStagePda, true);

    publicUsdcVault = await getAssociatedTokenAddress(usdcMint, publicStagePda, true);
    publicUsdtVault = await getAssociatedTokenAddress(usdtMint, publicStagePda, true);

    // 4. Crear las ATAs del inversor de prueba y acuñarle fondos iniciales
    investorUsdcAta = await createAssociatedTokenAccount(
      provider.connection,
      admin,
      usdcMint,
      investor.publicKey
    );

    investorUsdtAta = await createAssociatedTokenAccount(
      provider.connection,
      admin,
      usdtMint,
      investor.publicKey
    );

    // Acuñar $100,000 USDC e USDT al inversor (6 decimales)
    await mintTo(provider.connection, admin, usdcMint, investorUsdcAta, admin, 100_000 * 1_000_000);
    await mintTo(provider.connection, admin, usdtMint, investorUsdtAta, admin, 100_000 * 1_000_000);
  });

  // Helper para imprimir la tabla de estado detallada paso a paso
  async function printStatusTable(title: string, stagePda: PublicKey, activeVault: PublicKey, tokenName: string, lastTransferUsd: number = 0) {
    const globalState = await program.account.globalState.fetch(globalStatePda);
    const stage = await program.account.stage.fetch(stagePda);

    let investorBalance = 0;
    let vaultBalance = 0;

    try {
      const ata = tokenName === "USDC" ? investorUsdcAta : investorUsdtAta;
      const res = await provider.connection.getTokenAccountBalance(ata);
      investorBalance = Number(res.value.amount) / 1_000_000;
    } catch {}

    try {
      const res = await provider.connection.getTokenAccountBalance(activeVault);
      vaultBalance = Number(res.value.amount) / 1_000_000;
    } catch {}

    console.log(`\n=================== ESTADO POST-TX: ${title.toUpperCase()} ===================`);
    console.table([
      { "Parámetro": "Global: Seed Finalizada?", "Valor": globalState.seedFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": "Global: Private Finalizada?", "Valor": globalState.privateFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": "Global: Public Finalizada?", "Valor": globalState.publicFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Activa?`, "Valor": stage.active ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Finalizada?`, "Valor": stage.finished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Tokens Vendidos`, "Valor": (Number(stage.tokensSold) / 1e9).toLocaleString() + " YESHUA" },
      { "Parámetro": `Transferencia Realizada`, "Valor": lastTransferUsd > 0 ? `-$${lastTransferUsd} ${tokenName} (Inversor) ➔ +$${lastTransferUsd} ${tokenName} (Bóveda)` : "Ninguna" },
      { "Parámetro": `Saldo Wallet Inversor (${tokenName})`, "Valor": `$${investorBalance.toLocaleString()}` },
      { "Parámetro": `Saldo Bóveda Etapa (${tokenName})`, "Valor": `$${vaultBalance.toLocaleString()}` }
    ]);
    console.log("========================================================================================\n");
  }

  it("Inicializa el estado global y las tres etapas (Seed, Private, Public) en una sola ix", async () => {
    // Ejecutar init_global
    const tx = await program.methods
      .initGlobal()
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        seedStage: seedStagePda,
        privateStage: privateStagePda,
        publicStage: publicStagePda,
        yeshuaMint: yeshuaMint,
        usdcMint: usdcMint,
        usdtMint: usdtMint,
        seedUsdcVault: seedUsdcVault,
        seedUsdtVault: seedUsdtVault,
        privateUsdcVault: privateUsdcVault,
        privateUsdtVault: privateUsdtVault,
        publicUsdcVault: publicUsdcVault,
        publicUsdtVault: publicUsdtVault,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions([
        ComputeBudgetProgram.setComputeUnitLimit({ units: 800000 })
      ])
      .rpc();

    console.log("Firma de la transacción init_global:", tx);

    // Validar el estado global unificado
    const globalState = await program.account.globalState.fetch(globalStatePda);
    expect(globalState.admin.toBase58()).to.equal(admin.publicKey.toBase58());
    expect(globalState.yeshuaMint.toBase58()).to.equal(yeshuaMint.toBase58());
    expect(globalState.usdcMint.toBase58()).to.equal(usdcMint.toBase58());
    expect(globalState.usdtMint.toBase58()).to.equal(usdtMint.toBase58());
    expect(globalState.seedFinished).to.be.false;
    expect(globalState.privateFinished).to.be.false;
    expect(globalState.publicFinished).to.be.false;

    // Imprimir tabla inicial
    await printStatusTable("Inicialización Global", seedStagePda, seedUsdcVault, "USDC", 0);
  });

  it("Permite comprar tokens en la etapa Seed con USDC de forma exitosa", async () => {
    // Monto de inversión: $1,500 (dentro de los límites de $1,000 a $25,000)
    const investAmount = new anchor.BN(1500 * 1_000_000);

    const tx = await program.methods
      .buySeedUsdc(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        stageUsdcVault: seedUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: investorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedUsdc:", tx);

    // Validar saldos
    const investorUsdcBalance = await provider.connection.getTokenAccountBalance(investorUsdcAta);
    const vaultUsdcBalance = await provider.connection.getTokenAccountBalance(seedUsdcVault);

    expect(Number(investorUsdcBalance.value.amount)).to.equal((100_000 - 1500) * 1_000_000);
    expect(Number(vaultUsdcBalance.value.amount)).to.equal(1500 * 1_000_000);

    // Validar estadísticas de tokens vendidos en la etapa Seed
    // $1,500 USDC a $0.002 por token = 750,000 tokens (con 9 decimales)
    const seedStage = await program.account.stage.fetch(seedStagePda);
    expect(seedStage.tokensSold.toString()).to.equal((750_000n * 1_000_000_000n).toString());
    expect(seedStage.finished).to.be.false;

    // Validar PDA de registro de inversor
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.investor.toBase58()).to.equal(investor.publicKey.toBase58());
    expect(investorRegistry.tokensBought.toString()).to.equal((750_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra
    await printStatusTable("Compra en Seed con USDC", seedStagePda, seedUsdcVault, "USDC", 1500);
  });

  it("Permite comprar tokens en la etapa Seed con USDT de forma exitosa", async () => {
    // Monto de inversión: $2,500 (dentro de los límites de $1,000 a $25,000)
    const investAmount = new anchor.BN(2500 * 1_000_000);

    const tx = await program.methods
      .buySeedUsdt(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        stageUsdtVault: seedUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: investorRegistryPda,
        usdtMint: usdtMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedUsdt:", tx);

    // Validar saldos
    const investorUsdtBalance = await provider.connection.getTokenAccountBalance(investorUsdtAta);
    const vaultUsdtBalance = await provider.connection.getTokenAccountBalance(seedUsdtVault);

    expect(Number(investorUsdtBalance.value.amount)).to.equal((100_000 - 2500) * 1_000_000);
    expect(Number(vaultUsdtBalance.value.amount)).to.equal(2500 * 1_000_000);

    // Validar PDA de registro de inversor
    // $750,000 (USDC) + $1,250,000 (USDT) = 2,000,000 tokens (con 9 decimales)
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((2_000_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra con USDT
    await printStatusTable("Compra en Seed con USDT", seedStagePda, seedUsdtVault, "USDT", 2500);
  });

  it("Falla al comprar tokens por debajo del monto mínimo permitido de la etapa", async () => {
    // Monto: $500 USDC (mínimo es $1,000)
    const tooLowAmount = new anchor.BN(500 * 1_000_000);

    try {
      await program.methods
        .buySeedUsdc(tooLowAmount)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: seedStagePda,
          stageUsdcVault: seedUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: investorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail("Debería haber fallado debido a que el monto de compra es menor que el mínimo permitido.");
    } catch (err: any) {
      expect(err.message).to.contain("El monto de compra es menor que el mínimo permitido.");
    }
  });

  it("Falla al comprar en la etapa Private antes de que finalice la etapa Seed", async () => {
    const investAmount = new anchor.BN(1000 * 1_000_000);

    try {
      await program.methods
        .buyPrivateUsdc(investAmount)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: privateStagePda,
          stageUsdcVault: privateUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: investorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail("Debería haber fallado porque la etapa Seed no ha finalizado.");
    } catch (err: any) {
      expect(err.message).to.contain("La etapa de preventa anterior no ha finalizado.");
    }
  });

  it("Permite finalizar la etapa Seed administrativamente y activar Private", async () => {
    // Finalizar Seed administrativamente
    await program.methods
      .setStageFinished(true)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
      })
      .rpc();

    // Activar Private administrativamente
    await program.methods
      .setStageActive(true)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
      })
      .rpc();

    const globalState = await program.account.globalState.fetch(globalStatePda);
    const seedStage = await program.account.stage.fetch(seedStagePda);
    const privateStage = await program.account.stage.fetch(privateStagePda);

    expect(globalState.seedFinished).to.be.true;
    expect(seedStage.finished).to.be.true;
    expect(privateStage.active).to.be.true;

    // Imprimir tabla después de las transiciones administrativas
    await printStatusTable("Transición Administrativa (Seed -> Private)", privateStagePda, privateUsdcVault, "USDC", 0);
  });

  it("Permite comprar tokens en la etapa Private con USDC exitosamente después de que finaliza Seed", async () => {
    // Compra en Private: $1,000 (límite mínimo de Private es $250)
    const investAmount = new anchor.BN(1000 * 1_000_000);

    const tx = await program.methods
      .buyPrivateUsdc(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        stageUsdcVault: privateUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: investorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPrivateUsdc:", tx);

    const privateStage = await program.account.stage.fetch(privateStagePda);
    // $1,000 a precio de Private $0.004 = 250,000 tokens (con 9 decimales)
    expect(privateStage.tokensSold.toString()).to.equal((250_000n * 1_000_000_000n).toString());

    // Validar PDA de registro de inversor
    // $2,000,000 (de Seed) + $250,000 (de Private) = 2,250,000 tokens (con 9 decimales)
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((2_250_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra en Private
    await printStatusTable("Compra en Private con USDC", privateStagePda, privateUsdcVault, "USDC", 1000);
  });
});
