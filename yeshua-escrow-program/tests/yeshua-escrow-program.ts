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
  // Configure provider with custom RPC if defined in environment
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

  // Test investor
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
    // Send 0.01 SOL from admin (dev) wallet to test investor to pay fees and rent
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports: 0.01 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // 1. Create test mints for YESHUA, USDC, and USDT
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

    // 2. Derive global state and stage PDAs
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

    // 3. Derive USDC and USDT vault addresses for each stage (ATAs of the Stage PDA)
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

    // 4. Create ATAs for test investor and mint initial funds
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

    // Mint $100,000 USDC and USDT to investor (6 decimals)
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

  // Helper to print detailed status table step by step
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
        const res = await provider.connection.getTokenAccountBalance(
          activeVault
        );
        vaultBalance = Number(res.value.amount) / 1_000_000;
      } catch { }
    }

    const transferStr =
      lastTransferAmount > 0
        ? `-${lastTransferAmount.toLocaleString()} ${tokenName} (Investor) ➔ +${lastTransferAmount.toLocaleString()} ${tokenName} (Vault)`
        : "None";

    const invBalStr =
      tokenName === "SOL"
        ? `${investorBalance.toLocaleString()} SOL`
        : `$${investorBalance.toLocaleString()}`;
    const vaultBalStr =
      tokenName === "SOL"
        ? `${vaultBalance.toLocaleString()} SOL`
        : `$${vaultBalance.toLocaleString()}`;

    console.log(
      `\n=================== POST-TX STATE: ${title.toUpperCase()} ===================`
    );
    console.table([
      {
        Parameter: "Global: Seed Finished?",
        Value: globalState.seedFinished ? "YES ✅" : "NO ❌",
      },
      {
        Parameter: "Global: Private Finished?",
        Value: globalState.privateFinished ? "YES ✅" : "NO ❌",
      },
      {
        Parameter: "Global: Public Finished?",
        Value: globalState.publicFinished ? "YES ✅" : "NO ❌",
      },
      {
        Parameter: `Stage (${stage.name.toUpperCase()}): Active?`,
        Value: stage.active ? "YES ✅" : "NO ❌",
      },
      {
        Parameter: `Stage (${stage.name.toUpperCase()}): Finished?`,
        Value: stage.finished ? "YES ✅" : "NO ❌",
      },
      {
        Parameter: `Stage (${stage.name.toUpperCase()}): Tokens Sold`,
        Value: (Number(stage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
      },
      { Parameter: `Transfer Executed`, Value: transferStr },
      { Parameter: `Investor Wallet Balance (${tokenName})`, Value: invBalStr },
      { Parameter: `Stage Vault Balance (${tokenName})`, Value: vaultBalStr },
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

  it("Initializes global state and the three stages (Seed, Private, Public) in a single ix", async () => {
    // Execute init_global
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

    console.log("init_global transaction signature:", tx);

    // Validate unified global state
    const globalState = await program.account.globalState.fetch(globalStatePda);
    expect(globalState.admin.toBase58()).to.equal(admin.publicKey.toBase58());
    expect(globalState.yeshuaMint.toBase58()).to.equal(yeshuaMint.toBase58());
    expect(globalState.usdcMint.toBase58()).to.equal(usdcMint.toBase58());
    expect(globalState.usdtMint.toBase58()).to.equal(usdtMint.toBase58());
    expect(globalState.seedFinished).to.be.false;
    expect(globalState.privateFinished).to.be.false;
    expect(globalState.publicFinished).to.be.false;

    // Print initial status table
    await printStatusTable(
      "Global Initialization",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      0
    );
  });

  it("Successfully allows buying tokens in Seed stage with USDC", async () => {
    // Investment amount: $1,500 (within limits of $1,000 to $25,000)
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

    console.log("buySeedUsdc transaction signature:", tx);

    // Validate balances
    const investorUsdcBalance =
      await provider.connection.getTokenAccountBalance(investorUsdcAta);
    const vaultUsdcBalance = await provider.connection.getTokenAccountBalance(
      seedUsdcVault
    );

    expect(Number(investorUsdcBalance.value.amount)).to.equal(
      (100_000 - 1500) * 1_000_000
    );
    expect(Number(vaultUsdcBalance.value.amount)).to.equal(1500 * 1_000_000);

    // Validate tokens sold stats in Seed stage
    // $1,500 USDC at $0.002 per token = 750,000 tokens (9 decimals)
    const seedStage = await program.account.stage.fetch(seedStagePda);
    expect(seedStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );
    expect(seedStage.finished).to.be.false;

    // Validate investor registry PDA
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

    // Print post-purchase table
    await printStatusTable(
      "Seed Purchase with USDC",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      1500
    );
  });

  it("Successfully allows buying tokens in Seed stage with USDT", async () => {
    // Investment amount: $2,500 (within limits of $1,000 to $25,000)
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

    console.log("buySeedUsdt transaction signature:", tx);

    // Validate balances
    const investorUsdtBalance =
      await provider.connection.getTokenAccountBalance(investorUsdtAta);
    const vaultUsdtBalance = await provider.connection.getTokenAccountBalance(
      seedUsdtVault
    );

    expect(Number(investorUsdtBalance.value.amount)).to.equal(
      (100_000 - 2500) * 1_000_000
    );
    expect(Number(vaultUsdtBalance.value.amount)).to.equal(2500 * 1_000_000);

    // Validate investor registry PDA
    // $750,000 (USDC) + $1,250,000 (USDT) = 2,000,000 tokens (9 decimals)
    const investorRegistry = await program.account.investorRegistry.fetch(
      seedInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (2_000_000n * 1_000_000_000n).toString()
    );

    // Print post-purchase table with USDT
    await printStatusTable(
      "Seed Purchase with USDT",
      seedStagePda,
      seedUsdtVault,
      "USDT",
      2500
    );
  });

  it("Successfully allows buying tokens in Seed stage with SOL", async () => {
    // Wallet needs sufficient SOL for $1,500 purchase
    // Get SOL price
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    // Invest $1,500 USD in SOL
    const usdAmount = 1500;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transfer SOL from admin to investor to avoid faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calculate tokens to buy based on SOL amount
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

    console.log("buySeedSol transaction signature:", tx);

    const balanceAfter = await provider.connection.getBalance(seedSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validate tokens bought dynamically
    const expectedTotalTokens = 2_000_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      seedInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Seed Purchase with SOL",
      seedStagePda,
      seedSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
  });

  it("Successfully allows buying exactly the maximum_buy_usd on Seed stage with USDC", async () => {
    // maximum_buy_usd is $25,000
    // $25,000 / $0.002 = 12,500,000 tokens
    const maxBuyer = Keypair.generate();

    // Transfer SOL to maxBuyer for fees
    const transferSolTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: maxBuyer.publicKey,
        lamports: 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferSolTx, [admin]);

    // Create USDC ATA and mint $25,000 USDC
    const maxBuyerUsdcAta = await createAssociatedTokenAccount(
      provider.connection,
      admin,
      usdcMint,
      maxBuyer.publicKey
    );
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      maxBuyerUsdcAta,
      admin,
      25_000 * 1_000_000
    );

    // Derive investor registry for maxBuyer
    const [maxBuyerSeedRegistryPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("investor-registry"),
        seedStagePda.toBuffer(),
        maxBuyer.publicKey.toBuffer(),
      ],
      program.programId
    );

    const tokensToBuy = new anchor.BN(12_500_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buySeedUsdc(tokensToBuy)
      .accounts({
        investor: maxBuyer.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        stageUsdcVault: seedUsdcVault,
        investorUsdcAta: maxBuyerUsdcAta,
        investorRegistry: maxBuyerSeedRegistryPda,
        usdcMint: usdcMint,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([maxBuyer])
      .rpc();

    console.log("buySeedUsdc (maximum) transaction signature:", tx);

    // Verify balances
    const maxBuyerUsdcBalance = await provider.connection.getTokenAccountBalance(maxBuyerUsdcAta);
    expect(Number(maxBuyerUsdcBalance.value.amount)).to.equal(0);

    const investorRegistry = await program.account.investorRegistry.fetch(
      maxBuyerSeedRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      tokensToBuy.toString()
    );
  });

  it("Successfully allows buying exactly the maximum_buy_usd on Seed stage with SOL", async () => {
    // maximum_buy_usd is $25,000
    // Get SOL price to know how much SOL to send to maxBuyer
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    const usdAmount = 25000;
    const amountLamportsVal = (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    const maxBuyer = Keypair.generate();

    // Transfer SOL to maxBuyer (including enough for the buy + fees)
    const transferSolTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: maxBuyer.publicKey,
        lamports: amountLamports.toNumber() + 0.1 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferSolTx, [admin]);

    // Derive investor registry for maxBuyer
    const [maxBuyerSeedRegistryPda] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("investor-registry"),
        seedStagePda.toBuffer(),
        maxBuyer.publicKey.toBuffer(),
      ],
      program.programId
    );

    // Tokens to buy for $25k is exactly 12,500,000 YESHUA (since price is $0.002)
    const tokensToBuy = new anchor.BN(12_500_000).mul(new anchor.BN(1e9));

    const tx = await program.methods
      .buySeedSol(tokensToBuy)
      .accounts({
        investor: maxBuyer.publicKey,
        globalState: globalStatePda,
        stage: seedStagePda,
        solVault: seedSolVault,
        investorRegistry: maxBuyerSeedRegistryPda,
        priceUpdate: pythPriceUpdateAccount,
        systemProgram: SystemProgram.programId,
      })
      .signers([maxBuyer])
      .rpc();

    console.log("buySeedSol (maximum) transaction signature:", tx);

    // Verify registry
    const investorRegistry = await program.account.investorRegistry.fetch(
      maxBuyerSeedRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      tokensToBuy.toString()
    );
  });

  it("Fails when buying tokens below the stage's minimum allowed amount", async () => {
    // Amount: $500 USDC (minimum is $1,000)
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
        "Should have failed because purchase amount is below minimum allowed."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "The purchase amount is below the minimum allowed."
      );
    }
  });

  it("Fails when buying in Private stage before Seed stage finishes", async () => {
    // Activating Private administratively first so it's active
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
        "Should have failed because Seed stage has not finished."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "The previous presale stage has not finished."
      );
    }
  });

  it("Completely sells out Seed stage to mark it as finished", async () => {
    // Dynamically calculate remaining tokens
    const seedStageBefore = await program.account.stage.fetch(seedStagePda);
    const remainingTokens = seedStageBefore.allocatedTokens.sub(
      seedStageBefore.tokensSold
    );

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
    }

    // Buy remaining residue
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

    // Print table after finishing Seed
    const residueUsd = residue
      .muln(seedStageBefore.priceUsd.toNumber())
      .div(new anchor.BN(1e9))
      .toNumber();
    await printStatusTable(
      "Seed Finalization by Total Sellout",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      residueUsd
    );
  });

  it("Successfully allows buying tokens in Private stage with USDC after Seed finishes", async () => {
    // Private purchase: $1,000 (Private minimum limit is $250)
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

    console.log("buyPrivateUsdc transaction signature:", tx);

    const privateStage = await program.account.stage.fetch(privateStagePda);
    // $1,000 at Private price $0.004 = 250,000 tokens (9 decimals)
    expect(privateStage.tokensSold.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Validate investor registry PDA
    // Private total: 250,000 tokens.
    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(investorRegistry.stage.toBase58()).to.equal(
      privateStagePda.toBase58()
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Print post-purchase table in Private
    await printStatusTable(
      "Private Purchase with USDC",
      privateStagePda,
      privateUsdcVault,
      "USDC",
      1000
    );
  });

  it("Successfully allows buying tokens in Private stage with USDT", async () => {
    // Private purchase: $2,000 (within limits of $250 to $10,000)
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

    console.log("buyPrivateUsdt transaction signature:", tx);

    const privateStage = await program.account.stage.fetch(privateStagePda);
    // Previous Private purchase: 250,000 tokens ($1,000 USDC)
    // Current purchase: $2,000 at Private price $0.004 = 500,000 tokens (9 decimals)
    // Total sold in Private: 750,000 tokens
    expect(privateStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Validate investor registry PDA
    // Total Private: 750,000 tokens (250,000 USDC + 500,000 USDT)
    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Print post-purchase table with USDT in Private
    await printStatusTable(
      "Private Purchase with USDT",
      privateStagePda,
      privateUsdtVault,
      "USDT",
      2000
    );
  });

  it("Successfully allows buying tokens in Private stage with SOL", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    console.log("SOL/USD Price: ", solPriceUsd);

    // Invest $500 USD in SOL
    const usdAmount = 500;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transfer SOL from admin to investor to avoid faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calculate tokens to buy based on SOL amount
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

    console.log("buyPrivateSol transaction signature:", tx);

    const balanceAfter = await provider.connection.getBalance(privateSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validate tokens bought dynamically
    const expectedTotalTokens = 750_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      privateInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Private Purchase with SOL",
      privateStagePda,
      privateSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
  });

  it("Fails when buying in Public stage before Private stage finishes", async () => {
    // Activating Public administratively first so it's active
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
        "Should have failed because Private stage has not finished."
      );
    } catch (err: any) {
      expect(err.message).to.contain(
        "The previous presale stage has not finished."
      );
    }
  });

  it("Completely sells out Private stage to mark it as finished", async () => {
    // Mint more test USDC to investor to purchase all Private allocation ($418,600 USD)
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      investorUsdcAta,
      admin,
      500_000 * 1_000_000
    );

    // Dynamically calculate remaining tokens
    const privateStageBefore = await program.account.stage.fetch(
      privateStagePda
    );
    const remainingTokens = privateStageBefore.allocatedTokens.sub(
      privateStageBefore.tokensSold
    );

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
    }

    // Buy remaining residue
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

    // Print table after finishing Private
    const residueUsd = residue
      .muln(privateStageBefore.priceUsd.toNumber())
      .div(new anchor.BN(1e9))
      .toNumber();
    await printStatusTable(
      "Private Finalization by Total Sellout",
      privateStagePda,
      privateUsdcVault,
      "USDC",
      residueUsd
    );
  });

  it("Successfully allows buying tokens in Public stage with USDC after Private finishes", async () => {
    // Public purchase: $1,500 (within limits of $50 to $5,000)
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

    console.log("buyPublicUsdc transaction signature:", tx);

    const publicStage = await program.account.stage.fetch(publicStagePda);
    // $1,500 at Public price $0.006 = 250,000 tokens (9 decimals)
    expect(publicStage.tokensSold.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Validate investor registry PDA
    // Total Public: 250,000 tokens
    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(investorRegistry.stage.toBase58()).to.equal(
      publicStagePda.toBase58()
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (250_000n * 1_000_000_000n).toString()
    );

    // Print post-purchase table in Public with USDC
    await printStatusTable(
      "Public Purchase with USDC",
      publicStagePda,
      publicUsdcVault,
      "USDC",
      1500
    );
  });

  it("Successfully allows buying tokens in Public stage with USDT", async () => {
    // Public purchase: $3,000 (within limits of $50 to $5,000)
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

    console.log("buyPublicUsdt transaction signature:", tx);

    const publicStage = await program.account.stage.fetch(publicStagePda);
    // Previous Public purchase: 250,000 tokens ($1,500 USDC)
    // Current purchase: $3,000 at Public price $0.006 = 500,000 tokens (9 decimals)
    // Total sold in Public: 750,000 tokens
    expect(publicStage.tokensSold.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Validate investor registry PDA
    // Total Public: 750,000 tokens (250,000 USDC + 500,000 USDT)
    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(investorRegistry.tokensBought.toString()).to.equal(
      (750_000n * 1_000_000_000n).toString()
    );

    // Print post-purchase table in Public with USDT
    await printStatusTable(
      "Public Purchase with USDT",
      publicStagePda,
      publicUsdtVault,
      "USDT",
      3000
    );
  });

  it("Successfully allows buying tokens in Public stage with SOL", async () => {
    const { price, exponent } = await getSolPriceFeedVal();
    const solPriceUsd = price / 10 ** Math.abs(exponent);

    // Invest $150 USD in SOL
    const usdAmount = 150;
    const amountLamportsVal =
      (usdAmount / solPriceUsd) * anchor.web3.LAMPORTS_PER_SOL;
    const amountLamports = new anchor.BN(Math.ceil(amountLamportsVal));

    // Transfer SOL from admin to investor to avoid faucet rate limits
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: investor.publicKey,
        lamports:
          amountLamports.toNumber() + 0.05 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    // Calculate tokens to buy based on SOL amount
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

    console.log("buyPublicSol transaction signature:", tx);

    const balanceAfter = await provider.connection.getBalance(publicSolVault);
    expect(balanceAfter - balanceBefore).to.be.closeTo(
      amountLamports.toNumber(),
      amountLamports.toNumber() * 0.02
    );

    // Validate tokens bought dynamically
    const expectedTotalTokens = 750_000_000_000_000 + tokensToBuy.toNumber();

    const investorRegistry = await program.account.investorRegistry.fetch(
      publicInvestorRegistryPda
    );
    expect(Number(investorRegistry.tokensBought)).to.be.closeTo(
      expectedTotalTokens,
      expectedTotalTokens * 0.02
    );

    await printStatusTable(
      "Public Purchase with SOL",
      publicStagePda,
      publicSolVault,
      "SOL",
      amountLamports.toNumber() / anchor.web3.LAMPORTS_PER_SOL
    );
  });

  it("Checks cumulative total funding across all stages and balances of all vaults", async () => {
    // Fetch final balances of all USDC and USDT vaults across all stages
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
      "\n=================== FINAL STAGE FUNDING REPORT ==================="
    );
    console.table([
      {
        Stage: "Seed",
        "Tokens Sold":
          (Number(seedStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "USDC Balance": `$${(
          Number(seedUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "USDT Balance": `$${(
          Number(seedUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "SOL Balance (Lamports)": `${seedSolBal.toLocaleString()} lamports`,
      },
      {
        Stage: "Private",
        "Tokens Sold":
          (Number(privateStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "USDC Balance": `$${(
          Number(privateUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "USDT Balance": `$${(
          Number(privateUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "SOL Balance (Lamports)": `${privateSolBal.toLocaleString()} lamports`,
      },
      {
        Stage: "Public",
        "Tokens Sold":
          (Number(publicStage.tokensSold) / 1e9).toLocaleString() + " YESHUA",
        "USDC Balance": `$${(
          Number(publicUsdcBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "USDT Balance": `$${(
          Number(publicUsdtBal.value.amount) / 1e6
        ).toLocaleString()}`,
        "SOL Balance (Lamports)": `${publicSolBal.toLocaleString()} lamports`,
      },
    ]);
    console.log(
      "===================================================================\n"
    );
  });

  it("Successfully allows admin to withdraw SOL from a stage's vault", async () => {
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

    console.log("withdrawSol transaction signature:", tx);

    const seedSolVaultBalAfter = await provider.connection.getBalance(
      seedSolVault
    );
    expect(seedSolVaultBal - seedSolVaultBalAfter).to.equal(
      withdrawAmount.toNumber()
    );
  });

  it("Fails when withdrawing tokens if stage has not finished", async () => {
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

      expect.fail("Should have failed because stage has not finished.");
    } catch (err: any) {
      expect(err.message).to.contain(
        "The presale stage has not finished yet."
      );
    }
  });

  it("Successfully allows admin to withdraw tokens from a finished stage's vault", async () => {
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
    } catch { }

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

    console.log("withdrawTokens (USDC) transaction signature:", tx);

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

  it("Completely sells out Public stage to mark it as finished", async () => {
    // Mint more USDC to investor to buy entire Public allocation ($897,000 USD)
    await mintTo(
      provider.connection,
      admin,
      usdcMint,
      investorUsdcAta,
      admin,
      900_000 * 1_000_000
    );

    // Dynamically calculate remaining tokens in Public stage
    const publicStageBefore = await program.account.stage.fetch(publicStagePda);
    const remainingTokens = publicStageBefore.allocatedTokens.sub(
      publicStageBefore.tokensSold
    );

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
    }

    // Buy remaining residue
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

  it("Successfully allows admin to withdraw tokens from finished Public stage vault", async () => {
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
    } catch { }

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

    console.log("withdrawTokens (USDC - Public) transaction signature:", tx);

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

  it("Successfully allows admin to withdraw all remaining funds from all vaults across all finished stages", async () => {
    const adminUsdcAta = await getAssociatedTokenAddress(
      usdcMint,
      admin.publicKey
    );
    const adminUsdtAta = await getAssociatedTokenAddress(
      usdtMint,
      admin.publicKey
    );

    // Ensure associated token accounts for admin exist
    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdcMint,
        admin.publicKey
      );
    } catch { }
    try {
      await createAssociatedTokenAccount(
        provider.connection,
        admin,
        usdtMint,
        admin.publicKey
      );
    } catch { }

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
      console.log(`Claiming remaining funds from stage: ${stg.name}`);

      // 1. Withdraw USDC if balance exists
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
        console.log(`  USDC successfully withdrawn from ${stg.name}`);
      }

      // 2. Withdraw USDT if balance exists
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
        console.log(`  USDT successfully withdrawn from ${stg.name}`);
      }

      // 3. Withdraw SOL if balance exceeds rent-exempt minimum (1,176,240 lamports)
      const solBal = await provider.connection.getBalance(stg.solVault);
      const rentExemptLimit = 1176240; // Rent of SolVault data account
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
        console.log(`  SOL successfully withdrawn from ${stg.name}`);
      }
    }

    // Verify all USDC and USDT vaults are empty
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
      expect(solAfter).to.be.at.most(1176240); // Only rent remains
    }
    console.log(
      "All funds from all stages were successfully withdrawn by admin."
    );
  });

  it("Fails to manually finalize a stage when called by non-admin", async () => {
    const nonAdmin = Keypair.generate();
    // Airdrop some SOL to non-admin to pay transaction fees
    const transferTx = new anchor.web3.Transaction().add(
      SystemProgram.transfer({
        fromPubkey: admin.publicKey,
        toPubkey: nonAdmin.publicKey,
        lamports: 0.01 * anchor.web3.LAMPORTS_PER_SOL,
      })
    );
    await provider.sendAndConfirm(transferTx, [admin]);

    console.log("finalizeStage (expect failure) accounts involved:");
    console.log("  non-admin (signer):", nonAdmin.publicKey.toBase58());
    console.log("  globalState (mut PDA):", globalStatePda.toBase58());
    console.log("  stage (mut PDA):", publicStagePda.toBase58());

    try {
      await program.methods
        .finalizeStage()
        .accounts({
          admin: nonAdmin.publicKey,
          globalState: globalStatePda,
          stage: publicStagePda,
        })
        .signers([nonAdmin])
        .rpc();
      expect.fail("Should have failed to finalize with non-admin signature");
    } catch (err: any) {
      expect(err.message).to.contain("You are not authorized to perform this administrative action.");
    }
  });

  it("Successfully finalizes a stage when called by admin", async () => {
    console.log("finalizeStage accounts involved:");
    console.log("  admin (signer):", admin.publicKey.toBase58());
    console.log("  globalState (mut PDA):", globalStatePda.toBase58());
    console.log("  stage (mut PDA):", publicStagePda.toBase58());

    const tx = await program.methods
      .finalizeStage()
      .accounts({
        admin: admin.publicKey,
        globalState: globalStatePda,
        stage: publicStagePda,
      })
      .rpc();

    console.log("finalizeStage transaction signature:", tx);

    const stageState = await program.account.stage.fetch(publicStagePda);
    expect(stageState.finished).to.be.true;
    expect(stageState.active).to.be.false;

    const globalState = await program.account.globalState.fetch(globalStatePda);
    expect(globalState.publicFinished).to.be.true;

    // Print final status tables for all stages
    console.log("\n=================== FINAL STAGES STATUS TABLES ===================");
    await printStatusTable(
      "Seed Stage Final Status",
      seedStagePda,
      seedUsdcVault,
      "USDC",
      0
    );
    await printStatusTable(
      "Private Stage Final Status",
      privateStagePda,
      privateUsdcVault,
      "USDC",
      0
    );
    await printStatusTable(
      "Public Stage Final Status",
      publicStagePda,
      publicUsdcVault,
      "USDC",
      0
    );
    console.log("===================================================================\n");
  });
});
