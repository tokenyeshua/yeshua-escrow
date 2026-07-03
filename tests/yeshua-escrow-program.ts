import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "../target/types/yeshua_escrow_program";
import {
  PublicKey,
  Keypair,
  SystemProgram,
  ComputeBudgetProgram,
} from "@solana/web3.js";
import {
  createMint,
  getAssociatedTokenAddress,
  createAssociatedTokenAccount,
  mintTo,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { expect } from "chai";
import { PythSolanaReceiver } from "@pythnetwork/pyth-solana-receiver";

describe("yeshua-escrow-program", () => {
  // Configurar el provider con RPC personalizado si está definido en el entorno
  const rpcUrl =
    process.env.CUSTOM_RPC ||
    anchor.AnchorProvider.env().connection.rpcEndpoint;

  console.log("RPC URL", rpcUrl);

  const connection = new anchor.web3.Connection(rpcUrl, "confirmed");
  const provider = new anchor.AnchorProvider(
    connection,
    anchor.AnchorProvider.env().wallet,
    { commitment: "confirmed" }
  );
  anchor.setProvider(provider);

  const program = anchor.workspace
    .YeshuaEscrowProgram as Program<YeshuaEscrowProgram>;
  const admin = (provider.wallet as anchor.Wallet).payer;

  let yeshuaMint: PublicKey;
  let usdcMint: PublicKey;
  let usdtMint: PublicKey;

  // PDAs
  let globalStatePda: PublicKey;
  let seedStagePda: PublicKey;
  let privateStagePda: PublicKey;
  let publicStagePda: PublicKey;
  let seedInvestorRegistryPda: PublicKey;
  let privateInvestorRegistryPda: PublicKey;
  let publicInvestorRegistryPda: PublicKey;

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
  const SOL_PRICE_FEED_ID =
    "0xef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
  const pythPriceUpdateAccount = new PublicKey(
    "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"
  );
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

    [seedInvestorRegistryPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("investor-registry"),
        seedStagePda.toBuffer(),
        investor.publicKey.toBuffer(),
      ],
      program.programId
    );

    [privateInvestorRegistryPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("investor-registry"),
        privateStagePda.toBuffer(),
        investor.publicKey.toBuffer(),
      ],
      program.programId
    );

    [publicInvestorRegistryPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("investor-registry"),
        publicStagePda.toBuffer(),
        investor.publicKey.toBuffer(),
      ],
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
    seedUsdcVault = await getAssociatedTokenAddress(
      usdcMint,
      seedStagePda,
      true
    );
    seedUsdtVault = await getAssociatedTokenAddress(
      usdtMint,
      seedStagePda,
      true
    );

    privateUsdcVault = await getAssociatedTokenAddress(
      usdcMint,
      privateStagePda,
      true
    );
    privateUsdtVault = await getAssociatedTokenAddress(
      usdtMint,
      privateStagePda,
      true
    );

    publicUsdcVault = await getAssociatedTokenAddress(
      usdcMint,
      publicStagePda,
      true
    );
    publicUsdtVault = await getAssociatedTokenAddress(
      usdtMint,
      publicStagePda,
      true
    );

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
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      investorUsdcAta,
      admin,
      100_000 * 1_000_000
    );
    await mintTo(
      provider.connection,
      admin,
      usdtMint,
      investorUsdtAta,
      admin,
      100_000 * 1_000_000
    );

    pythSolanaReceiver = new PythSolanaReceiver({
      connection: provider.connection,
      wallet: provider.wallet as any,
    });
  });

  // Helper para imprimir la tabla de estado detallada paso a paso
  async function printStatusTable(
    title: string,
    stagePda: PublicKey,
    activeVault: PublicKey,
    tokenName: string,
    lastTransferAmount: number = 0
  ) {
    const globalState = await program.account.globalState.fetch(globalStatePda);
    const stage = await program.account.stage.fetch(stagePda);

    let investorBalance = 0;
    let vaultBalance = 0;

    if (tokenName === "SOL") {
      try {
        const bal = await provider.connection.getBalance(investor.publicKey);
        investorBalance = bal / anchor.web3.LAMPORTS_PER_SOL;
      } catch {}

      try {
        const bal = await provider.connection.getBalance(activeVault);
        vaultBalance = bal / anchor.web3.LAMPORTS_PER_SOL;
      } catch {}
    } else {
      try {
        const ata = tokenName === "USDC" ? investorUsdcAta : investorUsdtAta;
        const res = await provider.connection.getTokenAccountBalance(ata);
        investorBalance = Number(res.value.amount) / 1_000_000;
      } catch {}

      try {
        const res = await provider.connection.getTokenAccountBalance(
          activeVault
        );
        vaultBalance = Number(res.value.amount) / 1_000_000;
      } catch {}
    }

    const transferStr =
      lastTransferAmount > 0
        ? `-${lastTransferAmount.toLocaleString()} ${tokenName} (Inversor) ➔ +${lastTransferAmount.toLocaleString()} ${tokenName} (Bóveda)`
        : "Ninguna";

    const invBalStr =
      tokenName === "SOL"
        ? `${investorBalance.toLocaleString()} SOL`
        : `$${investorBalance.toLocaleString()}`;
    const vaultBalStr =
      tokenName === "SOL"
        ? `${vaultBalance.toLocaleString()} SOL`
        : `$${vaultBalance.toLocaleString()}`;

    console.log(
      `\n=================== ESTADO POST-TX: ${title.toUpperCase()} ===================`
    );
    console.table([
      {
        Parámetro: "Global: Seed Finalizada?",
        Valor: globalState.seedFinished ? "SÍ ✅" : "NO ❌",
      },
      {
        Parámetro: "Global: Private Finalizada?",
        Valor: globalState.privateFinished ? "SÍ ✅" : "NO ❌",
      },
      {
        Parámetro: "Global: Public Finalizada?",
        Valor: globalState.publicFinished ? "SÍ ✅" : "NO ❌",
      },
      {
        Parámetro: `Etapa (${stage.name.toUpperCase()}): Activa?`,
        Valor: stage.active ? "SÍ ✅" : "NO ❌",
      },
      {
        Parámetro: `Etapa (${stage.name.toUpperCase()}): Finalizada?`,
        Valor: stage.finished ? "SÍ ✅" : "NO ❌",
      },
      {
        Parámetro: `Etapa (${stage.name.toUpperCase()}): Tokens Vendidos`,
        Valor: (Number(stage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
      },
      { Parámetro: `Transferencia Realizada`, Valor: transferStr },
      { Parámetro: `Saldo Wallet Inversor (${tokenName})`, Valor: invBalStr },
      { Parámetro: `Saldo Bóveda Etapa (${tokenName})`, Valor: vaultBalStr },
    ]);
    console.log(
      "========================================================================================\n"
    );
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
        ComputeBudgetProgram.setComputeUnitLimit({ units: 800000 }),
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
    await printStatusTable(
      "Inicialización Global",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      0
    );
  });

  it("Permite comprar tokens en la etapa Seed con USDC de forma exitosa", async () => {
    // Monto de inversión: $1,500 (dentro de los límites de $1,000 a $25,000)
    // $1,500 / $0.002 = 750,000 tokens
    const tokensToBuy = new anchor.BN(750_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buySeedUsdc(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        stageUsdcVault: seedUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: seedInvestorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedUsdc:", tx);

    // Validar saldos
    const investorUsdcBalance =
      await provider.connection.getTokenAccountBalance(investorUsdcAta);
    const vaultUsdcBalance = await provider.connection.getTokenAccountBalance(
      seedUsdcVault
    );

    expect(Number(investorUsdcBalance.value.amount)).to.equal(
      (100_000 - 1500) * 1_000_000
    );
    expect(Number(vaultUsdcBalance.value.amount)).to.equal(1500 * 1_000_000);

    // Validar estadísticas de tokens vendidos en la etapa Seed
    // $1,500 USDC a $0.002 por token = 750,000 tokens (con 9 decimales)
    const seedStage = await program.account.stage.fetch(seedStagePda);
    expect(seedStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );
    expect(seedStage.finished).to.be.false;

    // Validar PDA de registro de inversor
    const investorRegistry = await program.account.investorRegistry.fetch(
      seedInvestorRegistryPda
    );
    expect(investorRegistry.investor.toBase58()).to.equal(
      investor.publicKey.toBase58()
    );
    expect(investorRegistry.stage.toBase58()).to.equal(seedStagePda.toBase58());
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra
    await printStatusTable(
      "Compra en Seed con USDC",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      1500
    );
  });

  it("Permite comprar tokens en la etapa Seed con USDT de forma exitosa", async () => {
    // Monto de inversión: $2,500 (dentro de los límites de $1,000 a $25,000)
    // $2,500 / $0.002 = 1,250,000 tokens
    const tokensToBuy = new anchor.BN(1_250_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buySeedUsdt(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        stageUsdtVault: seedUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: seedInvestorRegistryPda,
        usdtMint: usdtMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedUsdt:", tx);

    // Validar saldos
    const investorUsdtBalance =
      await provider.connection.getTokenAccountBalance(investorUsdtAta);
    const vaultUsdtBalance = await provider.connection.getTokenAccountBalance(
      seedUsdtVault
    );

    expect(Number(investorUsdtBalance.value.amount)).to.equal(
      (100_000 - 2500) * 1_000_000
    );
    expect(Number(vaultUsdtBalance.value.amount)).to.equal(2500 * 1_000_000);

    // Validar PDA de registro de inversor
    // $750,000 (USDC) + $1,250,000 (USDT) = 2,000,000 tokens (con 9 decimales)
    const investorRegistry = await program.account.investorRegistry.fetch(
      seedInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (2_000_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra con USDT
    await printStatusTable(
      "Compra en Seed con USDT",
      seedStagePda,
      seedUsdtVault,
      "USDT",
      2500
    );
  });

  it("Permite comprar tokens en la etapa Seed con SOL de forma exitosa", async () => {
    // Billetera necesita SOL suficiente para la compra de $1500
    // Obtenemos precio de SOL
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    // Invertir $1500 USD en SOL
    const usdAmount = 1500;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calcular tokens a comprar basándonos en 1.75 SOL
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports
      .mul(new anchor.BN(price))
      .div(new anchor.BN(divisor))
      .toNumber();

    const seedStage = await program.account.stage.fetch(seedStagePda);
    const priceUsd = seedStage.priceUsd.toNumber();
    const tokensToBuy = new anchor.BN(
      Math.floor((amountPaymentUsd * 1e9) / priceUsd)
    );

    const balanceBefore = await provider.connection.getBalance(seedSolVault);

    const tx = await program.methods
      .buySeedSol(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        solVault: seedSolVault,
        investorRegistry: seedInvestorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buySeedSol:", tx);

    const balanceAfter = await provider.connection.getBalance(seedSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validar tokens comprados dinámicamente
    const expectedTotalTokens = 2_000_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      seedInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Compra en Seed con SOL",
      seedStagePda,
      seedSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
  });

  it("Falla al comprar tokens por debajo del monto mínimo permitido de la etapa", async () => {
    // Monto: $500 USDC (mínimo es $1,000)
    // $500 / $0.002 = 250,000 tokens
    const tokensToBuy = new anchor.BN(250_000).mul(new anchor.BN(1e9));

    try {
      await program.methods
        .buySeedUsdc(tokensToBuy)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: seedStagePda,
          stageUsdcVault: seedUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: seedInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail(
        "Debería haber fallado debido a que el monto de compra es menor que el mínimo permitido."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "El monto de compra es menor que el mínimo permitido."
      );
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

    // $1,000 / $0.004 = 250,000 tokens
    const tokensToBuy = new anchor.BN(250_000).mul(new anchor.BN(1e9));
    try {
      await program.methods
        .buyPrivateUsdc(tokensToBuy)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: privateStagePda,
          stageUsdcVault: privateUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: privateInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail(
        "Debería haber fallado porque la etapa Seed no ha finalizado."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "La etapa de preventa anterior no ha finalizado."
      );
    }
  });

  it("Vende por completo la etapa Seed para marcarla como finalizada", async () => {
    // Calculamos dinámicamente los tokens restantes
    const seedStageBefore = await program.account.stage.fetch(seedStagePda);
    const remainingTokens = seedStageBefore.allocatedTokens.sub(
      seedStageBefore.tokensSold
    );

    // Hacemos compras de a 5,000,000 tokens (equivalente a $10,000 USD) y el residuo final
    const blockTokens = new anchor.BN(5_000_000).mul(new anchor.BN(1e9));
    let totalTokensBought = new anchor.BN(0);
    while (totalTokensBought.add(blockTokens).lt(remainingTokens)) {
      await program.methods
        .buySeedUsdc(blockTokens)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: seedStagePda,
          stageUsdcVault: seedUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: seedInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();
      totalTokensBought = totalTokensBought.add(blockTokens);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    // Comprar el residuo restante
    const residue = remainingTokens.sub(totalTokensBought);
    if (residue.gt(new anchor.BN(0))) {
      await program.methods
        .buySeedUsdc(residue)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: seedStagePda,
          stageUsdcVault: seedUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: seedInvestorRegistryPda,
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
    const residueUsd = residue
      .muln(seedStageBefore.priceUsd.toNumber())
      .div(new anchor.BN(1e9))
      .toNumber();
    await printStatusTable(
      "Finalización de Seed por venta total",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      residueUsd
    );
  });

  it("Permite comprar tokens en la etapa Private con USDC exitosamente después de que finaliza Seed", async () => {
    // Compra en Private: $1,000 (límite mínimo de Private es $250)
    // $1,000 / $0.004 = 250,000 tokens
    const tokensToBuy = new anchor.BN(250_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buyPrivateUsdc(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        stageUsdcVault: privateUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: privateInvestorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPrivateUsdc:", tx);

    const privateStage = await program.account.stage.fetch(privateStagePda);
    // $1,000 a precio de Private $0.004 = 250,000 tokens (con 9 decimales)
    expect(privateStage.tokensSold.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Validar PDA de registro de inversor
    // Total de Private: 250,000 tokens.
    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(investorRegistry.stage.toBase58()).to.equal(
      privateStagePda.toBase58()
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra en Private
    await printStatusTable(
      "Compra en Private con USDC",
      privateStagePda,
      privateUsdcVault,
      "USDC",
      1000
    );
  });

  it("Permite comprar tokens en la etapa Private con USDT de forma exitosa", async () => {
    // Compra en Private: $2,000 (dentro de los límites de $250 a $10,000)
    // $2,000 / $0.004 = 500,000 tokens
    const tokensToBuy = new anchor.BN(500_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buyPrivateUsdt(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        stageUsdtVault: privateUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: privateInvestorRegistryPda,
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
    expect(privateStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Validar PDA de registro de inversor
    // Total de Private: 750,000 tokens (250,000 USDC + 500,000 USDT)
    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra con USDT en Private
    await printStatusTable(
      "Compra en Private con USDT",
      privateStagePda,
      privateUsdtVault,
      "USDT",
      2000
    );
  });

  it("Permite comprar tokens en la etapa Private con SOL de forma exitosa", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    console.log("Precio SOL/USD: ", solPriceUsd);

    // Invertir $500 USD en SOL
    const usdAmount = 500;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calcular tokens a comprar basándonos en 1.75 SOL
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports
      .mul(new anchor.BN(price))
      .div(new anchor.BN(divisor))
      .toNumber();

    const privateStage = await program.account.stage.fetch(privateStagePda);
    const priceUsd = privateStage.priceUsd.toNumber();
    const tokensToBuy = new anchor.BN(
      Math.floor((amountPaymentUsd * 1e9) / priceUsd)
    );

    const balanceBefore = await provider.connection.getBalance(privateSolVault);

    const tx = await program.methods
      .buyPrivateSol(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: privateStagePda,
        solVault: privateSolVault,
        investorRegistry: privateInvestorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPrivateSol:", tx);

    const balanceAfter = await provider.connection.getBalance(privateSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validar tokens comprados dinámicamente
    const expectedTotalTokens = 750_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Compra en Private con SOL",
      privateStagePda,
      privateSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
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

    // $1,000 / $0.006 = 166,666 tokens
    const tokensToBuy = new anchor.BN(166_666).mul(new anchor.BN(1e9));
    try {
      await program.methods
        .buyPublicUsdc(tokensToBuy)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
          stageUsdcVault: publicUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: publicInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();

      expect.fail(
        "Debería haber fallado porque la etapa Private no ha finalizado."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "La etapa de preventa anterior no ha finalizado."
      );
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
    const privateStageBefore = await program.account.stage.fetch(
      privateStagePda
    );
    const remainingTokens = privateStageBefore.allocatedTokens.sub(
      privateStageBefore.tokensSold
    );

    // Hacemos compras de a 2,500,000 tokens (equivalente a $10,000 USD) y el residuo final
    const blockTokens = new anchor.BN(2_500_000).mul(new anchor.BN(1e9));
    let totalTokensBought = new anchor.BN(0);
    while (totalTokensBought.add(blockTokens).lt(remainingTokens)) {
      await program.methods
        .buyPrivateUsdc(blockTokens)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: privateStagePda,
          stageUsdcVault: privateUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: privateInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();
      totalTokensBought = totalTokensBought.add(blockTokens);
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    // Comprar el residuo restante
    const residue = remainingTokens.sub(totalTokensBought);
    if (residue.gt(new anchor.BN(0))) {
      await program.methods
        .buyPrivateUsdc(residue)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: privateStagePda,
          stageUsdcVault: privateUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: privateInvestorRegistryPda,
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
    const residueUsd = residue
      .muln(privateStageBefore.priceUsd.toNumber())
      .div(new anchor.BN(1e9))
      .toNumber();
    await printStatusTable(
      "Finalización de Private por venta total",
      privateStagePda,
      privateUsdcVault,
      "USDC",
      residueUsd
    );
  });

  it("Permite comprar tokens en la etapa Public con USDC exitosamente después de que finaliza Private", async () => {
    // Compra en Public: $1,500 (dentro de los límites de $50 a $5,000)
    // $1,500 / $0.006 = 250,000 tokens
    const tokensToBuy = new anchor.BN(250_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buyPublicUsdc(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        stageUsdcVault: publicUsdcVault,
        investorUsdcAta: investorUsdcAta,
        investorRegistry: publicInvestorRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPublicUsdc:", tx);

    const publicStage = await program.account.stage.fetch(publicStagePda);
    // $1,500 a precio de Public $0.006 = 250,000 tokens (con 9 decimales)
    expect(publicStage.tokensSold.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Validar PDA de registro de inversor
    // Total de Public: 250,000 tokens
    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(investorRegistry.stage.toBase58()).to.equal(
      publicStagePda.toBase58()
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra en Public con USDC
    await printStatusTable(
      "Compra en Public con USDC",
      publicStagePda,
      publicUsdcVault,
      "USDC",
      1500
    );
  });

  it("Permite comprar tokens en la etapa Public con USDT de forma exitosa", async () => {
    // Compra en Public: $3,000 (dentro de los límites de $50 a $5,000)
    // $3,000 / $0.006 = 500,000 tokens
    const tokensToBuy = new anchor.BN(500_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buyPublicUsdt(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        stageUsdtVault: publicUsdtVault,
        investorUsdtAta: investorUsdtAta,
        investorRegistry: publicInvestorRegistryPda,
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
    expect(publicStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Validar PDA de registro de inversor
    // Total de Public: 750,000 tokens (250,000 USDC + 500,000 USDT)
    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Imprimir tabla post-compra en Public con USDT
    await printStatusTable(
      "Compra en Public con USDT",
      publicStagePda,
      publicUsdtVault,
      "USDT",
      3000
    );
  });

  it("Permite comprar tokens en la etapa Public con SOL de forma exitosa", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    // Invertir $150 USD en SOL
    const usdAmount = 150;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transferir SOL desde el admin al inversor para evitar faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calcular tokens a comprar basándonos en 1.75 SOL
    const power = 3 - exponent;
    const divisor = 10 ** power;
    const amountPaymentUsd = amountLamports
      .mul(new anchor.BN(price))
      .div(new anchor.BN(divisor))
      .toNumber();

    const publicStage = await program.account.stage.fetch(publicStagePda);
    const priceUsd = publicStage.priceUsd.toNumber();
    const tokensToBuy = new anchor.BN(
      Math.floor((amountPaymentUsd * 1e9) / priceUsd)
    );

    const balanceBefore = await provider.connection.getBalance(publicSolVault);

    const tx = await program.methods
      .buyPublicSol(tokensToBuy)
      .accounts({
        investor: investor.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
        solVault: publicSolVault,
        investorRegistry: publicInvestorRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([investor])
      .rpc();

    console.log("Firma de la transacción buyPublicSol:", tx);

    const balanceAfter = await provider.connection.getBalance(publicSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validar tokens comprados dinámicamente
    const expectedTotalTokens = 750_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Compra en Public con SOL",
      publicStagePda,
      publicSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
  });

  it("Comprueba el fondeo total acumulado de todas las rondas y el balance de todas sus bóvedas", async () => {
    // Obtener los balances finales de todas las bóvedas de USDC y USDT de todas las etapas
    const seedUsdcBal = await provider.connection.getTokenAccountBalance(
      seedUsdcVault
    );
    const seedUsdtBal = await provider.connection.getTokenAccountBalance(
      seedUsdtVault
    );
    const seedSolBal = await provider.connection.getBalance(seedSolVault);

    const privateUsdcBal = await provider.connection.getTokenAccountBalance(
      privateUsdcVault
    );
    const privateUsdtBal = await provider.connection.getTokenAccountBalance(
      privateUsdtVault
    );
    const privateSolBal = await provider.connection.getBalance(privateSolVault);

    const publicUsdcBal = await provider.connection.getTokenAccountBalance(
      publicUsdcVault
    );
    const publicUsdtBal = await provider.connection.getTokenAccountBalance(
      publicUsdtVault
    );
    const publicSolBal = await provider.connection.getBalance(publicSolVault);

    const seedStage = await program.account.stage.fetch(seedStagePda);
    const privateStage = await program.account.stage.fetch(privateStagePda);
    const publicStage = await program.account.stage.fetch(publicStagePda);

    console.log(
      "\n=================== REPORTE FINAL DE LAS RONDAS ==================="
    );
    console.table([
      {
        Ronda: "Seed",
        "Tokens Vendidos":
          (Number(seedStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(
          Number(seedUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance USDT": `$${(
          Number(seedUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance SOL (Lamports)": `${seedSolBal.toLocaleString()} lamports`,
      },
      {
        Ronda: "Private",
        "Tokens Vendidos":
          (Number(privateStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(
          Number(privateUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance USDT": `$${(
          Number(privateUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance SOL (Lamports)": `${privateSolBal.toLocaleString()} lamports`,
      },
      {
        Ronda: "Public",
        "Tokens Vendidos":
          (Number(publicStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "Balance USDC": `$${(
          Number(publicUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance USDT": `$${(
          Number(publicUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "Balance SOL (Lamports)": `${publicSolBal.toLocaleString()} lamports`,
      },
    ]);
    console.log(
      "===================================================================\n"
    );
  });

  it("Permite al administrador retirar SOL de la bóveda de una etapa de forma exitosa", async () => {
    const seedSolVaultBal = await provider.connection.getBalance(seedSolVault);
    expect(seedSolVaultBal).to.be.greaterThan(0);

    const rentExemptLimit = 1176240;
    const withdrawAmount = new anchor.BN(seedSolVaultBal - rentExemptLimit);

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

    const seedSolVaultBalAfter = await provider.connection.getBalance(
      seedSolVault
    );
    expect(seedSolVaultBal - seedSolVaultBalAfter).to.equal(
      withdrawAmount.toNumber()
    );
  });

  it("Falla al retirar tokens si la etapa no ha finalizado", async () => {
    const withdrawAmount = new anchor.BN(500 * 1_000_000);
    const adminUsdcAta = await getAssociatedTokenAddress(
      usdcMint,
      admin.publicKey
    );

    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch {}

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
      expect(err.message).to.contain(
        "La etapa de preventa aún no ha finalizado."
      );
    }
  });

  it("Permite al administrador retirar tokens de la bóveda de una etapa finalizada de forma exitosa", async () => {
    const seedUsdcBalBefore = await provider.connection.getTokenAccountBalance(
      seedUsdcVault
    );
    const withdrawAmount = new anchor.BN(seedUsdcBalBefore.value.amount);

    const adminUsdcAta = await getAssociatedTokenAddress(
      usdcMint,
      admin.publicKey
    );

    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch {}

    const adminUsdcBalBefore = await provider.connection.getTokenAccountBalance(
      adminUsdcAta
    );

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

    const seedUsdcBalAfter = await provider.connection.getTokenAccountBalance(
      seedUsdcVault
    );
    const adminUsdcBalAfter = await provider.connection.getTokenAccountBalance(
      adminUsdcAta
    );

    expect(Number(seedUsdcBalAfter.value.amount)).to.equal(0);
    expect(
      Number(adminUsdcBalAfter.value.amount) -
        Number(adminUsdcBalBefore.value.amount)
    ).to.equal(Number(withdrawAmount));
  });

  it("Vende por completo la etapa Public para marcarla como finalizada", async () => {
    // Acuñar más USDC al inversor para poder comprar todo el saldo de Public ($897,000 USD)
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      investorUsdcAta,
      admin,
      900_000 * 1_000_000
    );

    // Calculamos dinámicamente los tokens restantes en la etapa Public
    const publicStageBefore = await program.account.stage.fetch(publicStagePda);
    const remainingTokens = publicStageBefore.allocatedTokens.sub(
      publicStageBefore.tokensSold
    );

    // Hacemos compras de a 800,000 tokens (menos del máximo de $5,000) y el residuo final
    const blockTokens = new anchor.BN(800_000).mul(new anchor.BN(1e9));
    let totalTokensBought = new anchor.BN(0);
    while (totalTokensBought.add(blockTokens).lt(remainingTokens)) {
      await program.methods
        .buyPublicUsdc(blockTokens)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
          stageUsdcVault: publicUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: publicInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();
      totalTokensBought = totalTokensBought.add(blockTokens);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    // Comprar el residuo restante
    const residue = remainingTokens.sub(totalTokensBought);
    if (residue.gt(new anchor.BN(0))) {
      await program.methods
        .buyPublicUsdc(residue)
        .accounts({
          investor: investor.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
          stageUsdcVault: publicUsdcVault,
          investorUsdcAta: investorUsdcAta,
          investorRegistry: publicInvestorRegistryPda,
          usdcMint: usdcMint,
          tokenProgram: TOKEN_PROGRAM_ID,
          systemProgram: SystemProgram.programId,
        })
        .signers([investor])
        .rpc();
    }

    const publicStageAfter = await program.account.stage.fetch(publicStagePda);
    expect(publicStageAfter.finished).to.be.true;
    expect(Number(publicStageAfter.tokensSold)).to.equal(
      Number(publicStageAfter.allocatedTokens)
    );
  });

  it("Permite al administrador retirar tokens de la bóveda de la etapa Public finalizada de forma exitosa", async () => {
    const publicUsdcBalBefore =
      await provider.connection.getTokenAccountBalance(publicUsdcVault);
    const withdrawAmount = new anchor.BN(publicUsdcBalBefore.value.amount);

    const adminUsdcAta = await getAssociatedTokenAddress(
      usdcMint,
      admin.publicKey
    );

    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch {}

    const adminUsdcBalBefore = await provider.connection.getTokenAccountBalance(
      adminUsdcAta
    );

    const tx = await program.methods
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

    console.log("Firma de la transacción withdrawTokens (USDC - Public):", tx);

    const publicUsdcBalAfter = await provider.connection.getTokenAccountBalance(
      publicUsdcVault
    );
    const adminUsdcBalAfter = await provider.connection.getTokenAccountBalance(
      adminUsdcAta
    );

    expect(Number(publicUsdcBalAfter.value.amount)).to.equal(0);
    expect(
      Number(adminUsdcBalAfter.value.amount) -
        Number(adminUsdcBalBefore.value.amount)
    ).to.equal(Number(withdrawAmount));
  });

  it("Permite al administrador retirar todos los fondos restantes de todas las bóvedas de todas las etapas finalizadas", async () => {
    const adminUsdcAta = await getAssociatedTokenAddress(
      usdcMint,
      admin.publicKey
    );
    const adminUsdtAta = await getAssociatedTokenAddress(
      usdtMint,
      admin.publicKey
    );

    // Asegurar que las cuentas asociadas de tokens de admin existen
    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch {}
    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdtMint,
        admin.publicKey
      );
    } catch {}

    const stages = [
      {
        name: "Seed",
        pda: seedStagePda,
        usdcVault: seedUsdcVault,
        usdtVault: seedUsdtVault,
        solVault: seedSolVault,
      },
      {
        name: "Private",
        pda: privateStagePda,
        usdcVault: privateUsdcVault,
        usdtVault: privateUsdtVault,
        solVault: privateSolVault,
      },
      {
        name: "Public",
        pda: publicStagePda,
        usdcVault: publicUsdcVault,
        usdtVault: publicUsdtVault,
        solVault: publicSolVault,
      },
    ];

    for (const stg of stages) {
      console.log(`Reclamando fondos restantes de la ronda: ${stg.name}`);

      // 1. Retirar USDC si hay saldo
      const usdcBal = await provider.connection.getTokenAccountBalance(
        stg.usdcVault
      );
      const usdcAmt = new anchor.BN(usdcBal.value.amount);
      if (usdcAmt.gt(new anchor.BN(0))) {
        await program.methods
          .withdrawTokens(usdcAmt)
          .accounts({
            admin: admin.publicKey,
            globalState: globalStatePda,
            stage: stg.pda,
            vault: stg.usdcVault,
            adminTokenAccount: adminUsdcAta,
            mint: usdcMint,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([admin])
          .rpc();
        console.log(`  USDC retirado con éxito de ${stg.name}`);
      }

      // 2. Retirar USDT si hay saldo
      const usdtBal = await provider.connection.getTokenAccountBalance(
        stg.usdtVault
      );
      const usdtAmt = new anchor.BN(usdtBal.value.amount);
      if (usdtAmt.gt(new anchor.BN(0))) {
        await program.methods
          .withdrawTokens(usdtAmt)
          .accounts({
            admin: admin.publicKey,
            globalState: globalStatePda,
            stage: stg.pda,
            vault: stg.usdtVault,
            adminTokenAccount: adminUsdtAta,
            mint: usdtMint,
            tokenProgram: TOKEN_PROGRAM_ID,
          })
          .signers([admin])
          .rpc();
        console.log(`  USDT retirado con éxito de ${stg.name}`);
      }

      // 3. Retirar SOL si hay saldo superior al mínimo de renta (1,176,240 lamports)
      const solBal = await provider.connection.getBalance(stg.solVault);
      const rentExemptLimit = 1176240; // Renta de la cuenta de datos SolVault
      if (solBal > rentExemptLimit) {
        const withdrawSolAmt = new anchor.BN(solBal - rentExemptLimit);
        await program.methods
          .withdrawSol(withdrawSolAmt)
          .accounts({
            admin: admin.publicKey,
            globalState: globalStatePda,
            stage: stg.pda,
            solVault: stg.solVault,
            systemProgram: SystemProgram.programId,
          })
          .signers([admin])
          .rpc();
        console.log(`  SOL retirado con éxito de ${stg.name}`);
      }
    }

    // Verificar que todas las bóvedas de USDC y USDT están vacías
    for (const stg of stages) {
      const usdcAfter = await provider.connection.getTokenAccountBalance(
        stg.usdcVault
      );
      const usdtAfter = await provider.connection.getTokenAccountBalance(
        stg.usdtVault
      );
      const solAfter = await provider.connection.getBalance(stg.solVault);

      expect(Number(usdcAfter.value.amount)).to.equal(0);
      expect(Number(usdtAfter.value.amount)).to.equal(0);
      expect(solAfter).to.be.at.most(1176240); // Solo queda la renta
    }
    console.log(
      "Todos los fondos de todas las rondas fueron retirados exitosamente por el administrador."
    );
  });
});
