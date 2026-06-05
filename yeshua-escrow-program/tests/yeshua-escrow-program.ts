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
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";

describe("yeshua-escrow-program", () => {
  // Configurar el provider con RPC personalizado si está definido en el entorno
  const rpcUrl = process.env.CUSTOM_RPC || anchor.AnchorProvider.env().connection.rpcEndpoint;

  console.log("RPC URL", rpcUrl);

  const connection = new anchor.web3.Connection(rpcUrl, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    anchor.AnchorProvider.env().wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);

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

  // SOL Vaults (PDAs)
  let seedSolVault: PublicKey;
  let privateSolVault: PublicKey;
  let publicSolVault: PublicKey;

  // Inversor de prueba
  const investor = Keypair.generate();
  let investorUsdcAta: PublicKey;
  let investorUsdtAta: PublicKey;

  // Pyth Network SOL/USD Price Feed
  const SOL_PRICE_FEED_ID = "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
  const pythPriceUpdateAccount = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
  let pythSolanaReceiver: PythSolanaReceiver;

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

    [seedSolVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("sol-vault"), seedStagePda.toBuffer()],
      program.programId
    );

    [privateSolVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("sol-vault"), privateStagePda.toBuffer()],
      program.programId
    );

    [publicSolVault] = PublicKey.findProgramAddressSync(
      [Buffer.from("sol-vault"), publicStagePda.toBuffer()],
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

    pythSolanaReceiver = new PythSolanaReceiver({
      connection: provider.connection,
      wallet: provider.wallet as any,
    });
  });

  // Helper para imprimir la tabla de estado detallada paso a paso
  async function printStatusTable(title: string, stagePda: PublicKey, activeVault: PublicKey, tokenName: string, lastTransferAmount: number = 0) {
    const globalState = await program.account.globalState.fetch(globalStatePda);
    const stage = await program.account.stage.fetch(stagePda);

    let investorBalance = 0;
    let vaultBalance = 0;

    if (tokenName === "SOL") {
      try {
        const bal = await provider.connection.getBalance(investor.publicKey);
        investorBalance = bal / anchor.web3.LAMPORTS_PER_SOL;
      } catch { }

      try {
        const bal = await provider.connection.getBalance(activeVault);
        vaultBalance = bal / anchor.web3.LAMPORTS_PER_SOL;
      } catch { }
    } else {
      try {
        const ata = tokenName === "USDC" ? investorUsdcAta : investorUsdtAta;
        const res = await provider.connection.getTokenAccountBalance(ata);
        investorBalance = Number(res.value.amount) / 1_000_000;
      } catch { }

      try {
        const res = await provider.connection.getTokenAccountBalance(activeVault);
        vaultBalance = Number(res.value.amount) / 1_000_000;
      } catch { }
    }

    const transferStr = lastTransferAmount > 0
      ? `-${lastTransferAmount.toLocaleString()} ${tokenName} (Inversor) ➔ +${lastTransferAmount.toLocaleString()} ${tokenName} (Bóveda)`
      : "Ninguna";

    const invBalStr = tokenName === "SOL" ? `${investorBalance.toLocaleString()} SOL` : `$${investorBalance.toLocaleString()}`;
    const vaultBalStr = tokenName === "SOL" ? `${vaultBalance.toLocaleString()} SOL` : `$${vaultBalance.toLocaleString()}`;

    console.log(`\n=================== ESTADO POST-TX: ${title.toUpperCase()} ===================`);
    console.table([
      { "Parámetro": "Global: Seed Finalizada?", "Valor": globalState.seedFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": "Global: Private Finalizada?", "Valor": globalState.privateFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": "Global: Public Finalizada?", "Valor": globalState.publicFinished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Activa?`, "Valor": stage.active ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Finalizada?`, "Valor": stage.finished ? "SÍ ✅" : "NO ❌" },
      { "Parámetro": `Etapa (${stage.name.toUpperCase()}): Tokens Vendidos`, "Valor": (Number(stage.tokensSold) / 1e9).toLocaleString() + " YESHUA" },
      { "Parámetro": `Transferencia Realizada`, "Valor": transferStr },
      { "Parámetro": `Saldo Wallet Inversor (${tokenName})`, "Valor": invBalStr },
      { "Parámetro": `Saldo Bóveda Etapa (${tokenName})`, "Valor": vaultBalStr }
    ]);
    console.log("========================================================================================\n");
  }

  async function getSolPriceFeedVal() {
    try {
      const priceFeedAccount = await pythSolanaReceiver.fetchPriceFeedAccount(
        0,
        SOL_PRICE_FEED_ID
      );
      if (!priceFeedAccount) {
        return { price: 15000000000, exponent: -8 }; // $150.00 fallback
      }
      const price = priceFeedAccount.priceMessage.price.toNumber();
      const exponent = priceFeedAccount.priceMessage.exponent;
      return { price, exponent };
    } catch {
      return { price: 15000000000, exponent: -8 };
    }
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
        seedSolVault: seedSolVault,
        privateSolVault: privateSolVault,
        publicSolVault: publicSolVault,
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

  it("Permite comprar tokens en la etapa Seed con SOL de forma exitosa", async () => {
    // Billetera necesita SOL suficiente para la compra de $1500
    // Obtenemos precio de SOL
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / (10 ** Math.abs(exponent));

    // Invertir 1.5 SOL
    const amountLamports = new anchor.BN(1.75 * anchor.web3.LAMPORTS_PER_SOL);

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports: amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    const balanceBefore = await provider.connection.getBalance(seedSolVault);

    const tx = await program.methods
      .buySeedSol(amountLamports)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        solVault: seedSolVault,
        investorRegistry: investorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedSol:", tx);

    const balanceAfter = await provider.connection.getBalance(seedSolVault);
    expect(balanceAfter - balanceBefore).to.equal(amountLamports.toNumber());

    // Validar tokens comprados dinámicamente
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports.mul(new anchor.BN(price)).div(new anchor.BN(divisor)).toNumber();

    const seedStage = await program.account.stage.fetch(seedStagePda);
    const priceUsd = seedStage.priceUsd.toNumber();
    const tokensToBuy = Math.floor((amountPaymentUsd * 1e9) / priceUsd);
    const expectedTotalTokens = 2_000_000_000_000_000 + tokensToBuy;

    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(expectedTotalTokens, expectedTotalTokens * 0.02);

    await printStatusTable("Compra en Seed con SOL", seedStagePda, seedSolVault, "SOL", 1.75);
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
    // Activar Private administrativamente primero para que esté activa
    await program.methods
      .setStageActive(true)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
      })
      .rpc();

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

  it("Vende por completo la etapa Seed para marcarla como finalizada", async () => {
    // Calculamos dinámicamente los tokens restantes
    const seedStageBefore = await program.account.stage.fetch(seedStagePda);
    const remainingTokens = seedStageBefore.allocatedTokens.sub(seedStageBefore.tokensSold);

    const priceUsd = seedStageBefore.priceUsd.toNumber(); // e.g. 2000 microUSD
    const remainingUsd = remainingTokens.muln(priceUsd).div(new anchor.BN(1e9)).toNumber();

    // Hacemos compras de a $10,000 USD (con USDC) y el residuo final
    const buy10k = new anchor.BN(10_000 * 1_000_000);
    let totalSpent = 0;
    while (totalSpent + 10_000 * 1_000_000 < remainingUsd) {
      await program.methods
        .buySeedUsdc(buy10k)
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
      totalSpent += 10_000 * 1_000_000;
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    // Comprar el residuo restante
    const residue = remainingUsd - totalSpent;
    if (residue > 0) {
      const buyResidue = new anchor.BN(residue);
      await program.methods
        .buySeedUsdc(buyResidue)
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
    }

    const globalState = await program.account.globalState.fetch(globalStatePda);
    const seedStage = await program.account.stage.fetch(seedStagePda);

    expect(globalState.seedFinished).to.be.true;
    expect(seedStage.finished).to.be.true;

    // Imprimir tabla después de finalizar Seed
    await printStatusTable("Finalización de Seed por venta total", seedStagePda, seedUsdcVault, "USDC", residue);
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
    // Total de Seed: 44,850,000 tokens. Total de Private: 250,000 tokens.
    // Total acumulado: 45,100,000 tokens.
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((45_100_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra en Private
    await printStatusTable("Compra en Private con USDC", privateStagePda, privateUsdcVault, "USDC", 1000);
  });

  it("Permite comprar tokens en la etapa Private con USDT de forma exitosa", async () => {
    // Compra en Private: $2,000 (dentro de los límites de $250 a $10,000)
    const investAmount = new anchor.BN(2000 * 1_000_000);

    const tx = await program.methods
      .buyPrivateUsdt(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        stageUsdtVault: privateUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: investorRegistryPda,
        usdtMint: usdtMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPrivateUsdt:", tx);

    const privateStage = await program.account.stage.fetch(privateStagePda);
    // Compra anterior en Private: 250,000 tokens ($1,000 USDC)
    // Compra actual: $2,000 a precio de Private $0.004 = 500,000 tokens (con 9 decimales)
    // Total vendidos en Private: 750,000 tokens
    expect(privateStage.tokensSold.toString()).to.equal((750_000n * 1_000_000_000n).toString());

    // Validar PDA de registro de inversor
    // Total anterior: 45,100,000 tokens
    // Total nuevo: 45,100,000 + 500,000 = 45,600,000 tokens
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((45_600_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra con USDT en Private
    await printStatusTable("Compra en Private con USDT", privateStagePda, privateUsdtVault, "USDT", 2000);
  });

  it("Permite comprar tokens en la etapa Private con SOL de forma exitosa", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / (10 ** Math.abs(exponent));

    console.log("Precio SOL/USD: ", solPriceUsd);

    // Invertir 1.5 SOL
    const amountLamports = new anchor.BN(1.75 * anchor.web3.LAMPORTS_PER_SOL);

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports: amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    const balanceBefore = await provider.connection.getBalance(privateSolVault);

    const tx = await program.methods
      .buyPrivateSol(amountLamports)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        solVault: privateSolVault,
        investorRegistry: investorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPrivateSol:", tx);

    const balanceAfter = await provider.connection.getBalance(privateSolVault);
    expect(balanceAfter - balanceBefore).to.equal(amountLamports.toNumber());

    // Validar tokens comprados dinámicamente
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports.mul(new anchor.BN(price)).div(new anchor.BN(divisor)).toNumber();

    const privateStage = await program.account.stage.fetch(privateStagePda);
    const priceUsd = privateStage.priceUsd.toNumber();
    const tokensToBuy = Math.floor((amountPaymentUsd * 1e9) / priceUsd);
    const expectedTotalTokens = 45_600_000_000_000_000 + tokensToBuy;

    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(expectedTotalTokens, expectedTotalTokens * 0.02);

    await printStatusTable("Compra en Private con SOL", privateStagePda, privateSolVault, "SOL", 1.5);
  });

  it("Falla al comprar en la etapa Public antes de que finalice la etapa Private", async () => {
    // Activar Public administrativamente primero para que esté activa
    await program.methods
      .setStageActive(true)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
      })
      .rpc();

    const investAmount = new anchor.BN(1000 * 1_000_000);
    try {
      await program.methods
        .buyPublicUsdc(investAmount)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
          stageUsdcVault: publicUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: investorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail("Debería haber fallado porque la etapa Private no ha finalizado.");
    } catch (err: any) {
      expect(err.message).to.contain("La etapa de preventa anterior no ha finalizado.");
    }
  });

  it("Vende por completo la etapa Private para marcarla como finalizada", async () => {
    // Acuñar más USDC de prueba al inversor para poder comprar todo el saldo de Private ($418,600 USD)
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      investorUsdcAta,
      admin,
      500_000 * 1_000_000
    );

    // Calculamos dinámicamente los tokens restantes
    const privateStageBefore = await program.account.stage.fetch(privateStagePda);
    const remainingTokens = privateStageBefore.allocatedTokens.sub(privateStageBefore.tokensSold);

    const priceUsd = privateStageBefore.priceUsd.toNumber(); // e.g. 4000 microUSD
    const remainingUsd = remainingTokens.muln(priceUsd).div(new anchor.BN(1e9)).toNumber();

    // Hacemos compras de a $10,000 USD (con USDC) y el residuo final
    const buy10k = new anchor.BN(10_000 * 1_000_000);
    let totalSpent = 0;
    while (totalSpent + 10_000 * 1_000_000 < remainingUsd) {
      await program.methods
        .buyPrivateUsdc(buy10k)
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
      totalSpent += 10_000 * 1_000_000;
      await new Promise(resolve => setTimeout(resolve, 1500));
    }

    // Comprar el residuo restante
    const residue = remainingUsd - totalSpent;
    if (residue > 0) {
      const buyResidue = new anchor.BN(residue);
      await program.methods
        .buyPrivateUsdc(buyResidue)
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
    }

    const globalState = await program.account.globalState.fetch(globalStatePda);
    const privateStage = await program.account.stage.fetch(privateStagePda);

    expect(globalState.privateFinished).to.be.true;
    expect(privateStage.finished).to.be.true;

    // Imprimir tabla después de finalizar Private
    await printStatusTable("Finalización de Private por venta total", privateStagePda, privateUsdcVault, "USDC", residue);
  });

  it("Permite comprar tokens en la etapa Public con USDC exitosamente después de que finaliza Private", async () => {
    // Compra en Public: $1,500 (dentro de los límites de $50 a $5,000)
    const investAmount = new anchor.BN(1500 * 1_000_000);

    const tx = await program.methods
      .buyPublicUsdc(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        stageUsdcVault: publicUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: investorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPublicUsdc:", tx);

    const publicStage = await program.account.stage.fetch(publicStagePda);
    // $1,500 a precio de Public $0.006 = 250,000 tokens (con 9 decimales)
    expect(publicStage.tokensSold.toString()).to.equal((250_000n * 1_000_000_000n).toString());

    // Validar PDA de registro de inversor
    // Total anterior: 44,850,000 (Seed) + 104,650,000 (Private) + 250,000 (Public) = 149,750,000 tokens
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((149_750_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra en Public con USDC
    await printStatusTable("Compra en Public con USDC", publicStagePda, publicUsdcVault, "USDC", 1500);
  });

  it("Permite comprar tokens en la etapa Public con USDT de forma exitosa", async () => {
    // Compra en Public: $3,000 (dentro de los límites de $50 a $5,000)
    const investAmount = new anchor.BN(3000 * 1_000_000);

    const tx = await program.methods
      .buyPublicUsdt(investAmount)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        stageUsdtVault: publicUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: investorRegistryPda,
        usdtMint: usdtMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPublicUsdt:", tx);

    const publicStage = await program.account.stage.fetch(publicStagePda);
    // Compra anterior en Public: 250,000 tokens ($1,500 USDC)
    // Compra actual: $3,000 a precio de Public $0.006 = 500,000 tokens (con 9 decimales)
    // Total vendidos en Public: 750,000 tokens
    expect(publicStage.tokensSold.toString()).to.equal((750_000n * 1_000_000_000n).toString());

    // Validar PDA de registro de inversor
    // Total nuevo: 149,750,000 + 500,000 = 150,250,000 tokens
    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(investorRegistry.tokensBought.toString()).to.equal((150_250_000n * 1_000_000_000n).toString());

    // Imprimir tabla post-compra en Public con USDT
    await printStatusTable("Compra en Public con USDT", publicStagePda, publicUsdtVault, "USDT", 3000);
  });

  it("Permite comprar tokens en la etapa Public con SOL de forma exitosa", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / (10 ** Math.abs(exponent));

    // Invertir 1.5 SOL
    const amountLamports = new anchor.BN(1.75 * anchor.web3.LAMPORTS_PER_SOL);

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports: amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    const balanceBefore = await provider.connection.getBalance(publicSolVault);

    const tx = await program.methods
      .buyPublicSol(amountLamports)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        solVault: publicSolVault,
        investorRegistry: investorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPublicSol:", tx);

    const balanceAfter = await provider.connection.getBalance(publicSolVault);
    expect(balanceAfter - balanceBefore).to.equal(amountLamports.toNumber());

    // Validar tokens comprados dinámicamente
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports.mul(new anchor.BN(price)).div(new anchor.BN(divisor)).toNumber();

    const publicStage = await program.account.stage.fetch(publicStagePda);
    const priceUsd = publicStage.priceUsd.toNumber();
    const tokensToBuy = Math.floor((amountPaymentUsd * 1e9) / priceUsd);
    const expectedTotalTokens = 150_250_000_000_000_000 + tokensToBuy;

    const investorRegistry = await program.account.investorRegistry.fetch(investorRegistryPda);
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(expectedTotalTokens, expectedTotalTokens * 0.02);

    await printStatusTable("Compra en Public con SOL", publicStagePda, publicSolVault, "SOL", 1.75);
  });

  it("Comprueba el fondeo total acumulado de todas las rondas y el balance de todas sus bóvedas", async () => {
    // Obtener los balances finales de todas las bóvedas de USDC y USDT de todas las etapas
    const seedUsdcBal = await provider.connection.getTokenAccountBalance(seedUsdcVault);
    const seedUsdtBal = await provider.connection.getTokenAccountBalance(seedUsdtVault);
    const seedSolBal = await provider.connection.getBalance(seedSolVault);

    const privateUsdcBal = await provider.connection.getTokenAccountBalance(privateUsdcVault);
    const privateUsdtBal = await provider.connection.getTokenAccountBalance(privateUsdtVault);
    const privateSolBal = await provider.connection.getBalance(privateSolVault);

    const publicUsdcBal = await provider.connection.getTokenAccountBalance(publicUsdcVault);
    const publicUsdtBal = await provider.connection.getTokenAccountBalance(publicUsdtVault);
    const publicSolBal = await provider.connection.getBalance(publicSolVault);

    const seedStage = await program.account.stage.fetch(seedStagePda);
    const privateStage = await program.account.stage.fetch(privateStagePda);
    const publicStage = await program.account.stage.fetch(publicStagePda);

    console.log("\n=================== REPORTE FINAL DE LAS RONDAS ===================");
    console.table([
      {
        "Ronda": "Seed",
        "Tokens Vendidos": (Number(seedStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(Number(seedUsdcBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance USDT": `$${(Number(seedUsdtBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance SOL (Lamports)": `${seedSolBal.toLocaleString()} lamports`
      },
      {
        "Ronda": "Private",
        "Tokens Vendidos": (Number(privateStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(Number(privateUsdcBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance USDT": `$${(Number(privateUsdtBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance SOL (Lamports)": `${privateSolBal.toLocaleString()} lamports`
      },
      {
        "Ronda": "Public",
        "Tokens Vendidos": (Number(publicStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(Number(publicUsdcBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance USDT": `$${(Number(publicUsdtBal.value.amount) / 1e6).toLocaleString()}`,
        "Balance SOL (Lamports)": `${publicSolBal.toLocaleString()} lamports`
      }
    ]);
    console.log("===================================================================\n");
  });

  it("Permite al administrador retirar SOL de la bóveda de una etapa de forma exitosa", async () => {
    const seedSolVaultBal = await provider.connection.getBalance(seedSolVault);
    expect(seedSolVaultBal).to.be.greaterThan(0);

    const withdrawAmount = new anchor.BN(1.75 * anchor.web3.LAMPORTS_PER_SOL);

    const tx = await program.methods
      .withdrawSol(withdrawAmount)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        solVault: seedSolVault,
        systemProgram: SystemProgram.programId,
      })
      .signers([admin])
      .rpc();

    console.log("Firma de la transacción withdrawSol:", tx);

    const seedSolVaultBalAfter = await provider.connection.getBalance(seedSolVault);
    expect(seedSolVaultBal - seedSolVaultBalAfter).to.equal(withdrawAmount.toNumber());
  });

  it("Falla al retirar tokens si la etapa no ha finalizado", async () => {
    const withdrawAmount = new anchor.BN(500 * 1_000_000);
    const adminUsdcAta = await getAssociatedTokenAddress(usdcMint, admin.publicKey);

    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch { }

    try {
      await program.methods
        .withdrawTokens(withdrawAmount)
        .accounts({
          admin: admin.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
          vault: publicUsdcVault,
          adminTokenAccount: adminUsdcAta,
          mint: usdcMint,

          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([admin])
        .rpc();

      expect.fail("Debería haber fallado porque la etapa no ha finalizado.");
    } catch (err: any) {
      expect(err.message).to.contain("La etapa de preventa aún no ha finalizado.");
    }
  });

  it("Permite al administrador retirar tokens de la bóveda de una etapa finalizada de forma exitosa", async () => {
    const seedUsdcBalBefore = await provider.connection.getTokenAccountBalance(seedUsdcVault);
    const withdrawAmount = new anchor.BN(seedUsdcBalBefore.value.amount);

    const adminUsdcAta = await getAssociatedTokenAddress(usdcMint, admin.publicKey);

    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch { }

    const adminUsdcBalBefore = await provider.connection.getTokenAccountBalance(adminUsdcAta);

    const tx = await program.methods
      .withdrawTokens(withdrawAmount)
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        vault: seedUsdcVault,
        adminTokenAccount: adminUsdcAta,
        mint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([admin])
      .rpc();

    console.log("Firma de la transacción withdrawTokens (USDC):", tx);

    const seedUsdcBalAfter = await provider.connection.getTokenAccountBalance(seedUsdcVault);
    const adminUsdcBalAfter = await provider.connection.getTokenAccountBalance(adminUsdcAta);

    expect(Number(seedUsdcBalAfter.value.amount)).to.equal(0);
    expect(Number(adminUsdcBalAfter.value.amount) - Number(adminUsdcBalBefore.value.amount)).to.equal(Number(withdrawAmount));
  });
});

