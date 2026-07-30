# 🛡️ Yeshua Escrow - Solana Program

Welcome to the official repository of the **Yeshua Project Presale Smart Contract (Escrow)**, designed and developed using the **Anchor v0.32.1** framework for the Solana blockchain.

This contract manages the presale phases (Seed, Private, and Public) in a decentralized and secure manner, receiving contributions in **USDC** or **USDT** (as well as **SOL**), and enforcing individual and global limits according to the parameters specified in the Yeshua Project Tokenomics Whitepaper.

---

## 🏗️ Modular Project Architecture

Following engineering best practices in the Solana ecosystem, the program has been completely refactored and modularized. This cleanly separates the entry point from business logic, improving maintainability, readability, and facilitating future audits.

Below is the code structure under `programs/yeshua-escrow-program/src/`:

```text
src/
├── lib.rs                   # Main router and Anchor module declarations
├── errors.rs                # Definition of all custom errors (ErrorCode)
├── state/                   # On-chain persisted accounts (Data Models)
│   ├── mod.rs               # State submodule re-exporter
│   ├── global_state.rs      # Master state structure (GlobalState)
│   └── stage.rs             # Parameters and statistics for each presale stage (Stage)
└── instructions/            # Logic and account context validations
    ├── mod.rs               # Instruction submodule re-exporter
    ├── init_global.rs       # System initialization, stage setup, and vault creation
    ├── buy.rs               # Token purchases in Seed, Private, and Public with USDC/USDT/SOL
    └── admin.rs             # Administrative control functions (stage activation/withdrawal)
```

### 🗺️ Component Relationship Diagram

The contract's execution flow and component dependencies are structured as follows:

```mermaid
graph TD
    %% Node Styles
    classDef main fill:#3f51b5,stroke:#333,stroke-width:2px,color:#fff;
    classDef logic fill:#00bcd4,stroke:#333,stroke-width:1px,color:#fff;
    classDef state fill:#4caf50,stroke:#333,stroke-width:1px,color:#fff;
    classDef err fill:#f44336,stroke:#333,stroke-width:1px,color:#fff;

    subgraph Entrypoint
        lib[lib.rs]:::main
    end

    subgraph Errors
        errors[errors.rs]:::err
    end

    subgraph State & Accounts
        mod_state[state/mod.rs]:::state
        global_state[state/global_state.rs]:::state
        stage_state[state/stage.rs]:::state
    end

    subgraph Business Logic
        mod_inst[instructions/mod.rs]:::logic
        init_global[instructions/init_global.rs]:::logic
        buy[instructions/buy.rs]:::logic
        admin[instructions/admin.rs]:::logic
    end

    %% Relationships
    lib --> mod_inst
    lib --> mod_state
    lib --> errors
    
    mod_state --> global_state
    mod_state --> stage_state

    mod_inst --> init_global
    mod_inst --> buy
    mod_inst --> admin

    %% Data Access
    init_global -.-> global_state
    init_global -.-> stage_state
    
    buy -.-> global_state
    buy -.-> stage_state
    buy -.-> errors

    admin -.-> global_state
    admin -.-> stage_state
    admin -.-> errors
```

---

## 💾 Module Breakdown

### 1. `lib.rs` (Main Router)
Serves as the single entry point for the program. It contains no heavy business logic; instead, it exposes public Solana functions and forwards account contexts (`Context<T>`) directly to specific handlers in `instructions/`.

### 2. `errors.rs` (Error Control)
Defines the `ErrorCode` enum with descriptive error messages. This ensures that failed validations on the client (or test) side throw readable errors stating the exact business rule violated (e.g., purchase limit exceeded, stage inactive, etc.).

### 3. `state/` (On-Chain State Persistence)
*   **`global_state.rs`:** Holds the `admin` address (multisig / keypair), official network mints (YESHUA, USDC, USDT), and stage completion statuses.
*   **`stage.rs`:** Defines the `Stage` struct to generically model parameters for the three presale rounds. This includes pricing, token allocations, minimum/maximum buy limits, and the addresses of associated USDC, USDT, and SOL vaults for that PDA.

### 4. `instructions/` (Validations & Handlers)
*   **`init_global.rs`:** Configures system global state, initializes the 3 stage PDAs (`seed_stage`, `private_stage`, `public_stage`) in a single transaction, and creates associated token accounts (vaults) to receive USDC, USDT, and SOL.
*   **`buy.rs`:** Contains purchase handlers for stablecoins (`buy_seed_usdc`, `buy_seed_usdt`, `buy_private_usdc`, `buy_private_usdt`, `buy_public_usdc`, `buy_public_usdt`) and SOL (`buy_seed_sol`, `buy_private_sol`, `buy_public_sol` using Pyth Oracles for real-time price feeds).
    
    Unlike traditional models, purchase functions take the **exact number of tokens to buy** (`tokens_to_buy`) as input, and the smart contract dynamically calculates the total payment due (USDC/USDT or SOL). The handler validates:
    1. Requested stage is active and not finished.
    2. Previous stage has concluded (for Private and Public stages).
    3. Allocation has sufficient remaining tokens, capping to remaining tokens if necessary.
    4. Equivalent total USD cost (with 6 decimals) meets stage minimum and maximum buy thresholds.
    5. Transfers correct stablecoin amount (USDC/USDT) or converts and transfers exact SOL lamports from investor to vault.

*   **`admin.rs`:** Enables the administrator to manually adjust stage active statuses to provide flexible phase transitions when necessary, as well as withdraw funds from finished stage vaults.

---

## 📈 Business Parameters per Phase (Whitepaper)

The Yeshua presale consists of three rounds with fixed parameters configured automatically upon initialization:

| Phase | Token Price ($YESHUA) | Token Allocation | Minimum Purchase | Maximum Purchase |
| :--- | :--- | :--- | :--- | :--- |
| **Seed** | $0.002 | 44,850,000 | $1,000 USD | $25,000 USD |
| **Private** | $0.004 | 104,650,000 | $250 USD | $10,000 USD |
| **Public** | $0.006 | 149,500,000 | $50 USD | $5,000 USD |

> [!NOTE]
> All prices and purchase limits are evaluated with 6 decimal precision to align directly with USDC and USDT. For SOL purchases, the contract checks on-chain price feeds in real-time via Pyth Network. `$YESHUA` tokens use 9 decimals (Solana SPL standard granularity).

> [!IMPORTANT]
> The contract strictly enforces sequential stage progression: purchasing in **Private** requires **Seed** to be finished (`seed_finished` is True). Similarly, purchasing in **Public** requires **Private** to be finished (`private_finished` is True).

---

## 🛠️ Development & Verification Commands

To work in this repository, ensure you have **Rust**, **Solana CLI**, and **Anchor** installed.

### 1. Clone & Install Dependencies
```bash
cd yeshua-escrow-program
yarn install
```

### 2. Build Program
Make sure you are in `yeshua-escrow-program/` (where `Anchor.toml` is located). To compile and generate TypeScript IDL types:
```bash
anchor build
```

### 3. Run Automated Tests
From `yeshua-escrow-program/`, execute Mocha/TypeScript test suites to verify end-to-end financial logic and admin permissions:
```bash
anchor test
```

> [!TIP]
> To run tests faster without restarting the local Solana validator (if one is running in background):
> `anchor test --skip-local-validator`

### 4. Generate Codama Client

The project uses **Codama** (formerly Kinobi) to generate lightweight JavaScript/TypeScript clients for Solana Web3.js v2.0.

To generate the client, execute from `yeshua-escrow-program`:
```bash
source ~/.nvm/nvm.sh && npx ts-node scripts/create-codama-client.ts
```
*(Note: If `node` and `ts-node` are in your global `PATH`, you can skip `source ~/.nvm/nvm.sh` and run `npx ts-node scripts/create-codama-client.ts` directly).*

#### 🚨 Troubleshooting Common Build Issues

If running the Codama client generation script produces errors such as:
- **`Cannot find module 'path' or its corresponding type declarations`** / **`Cannot find module 'fs'`**
- **`Top-level 'await' expressions are only allowed when...`**
- **`error TS2578: Unused '@ts-expect-error' directive.`**

Follow these steps to resolve:

1. **Install Node.js types**:
   Ensure Node types are installed in dev dependencies:
   ```bash
   yarn add -D @types/node
   ```

2. **Enable Node types in `tsconfig.json`**:
   Open [tsconfig.json](./yeshua-escrow-program/tsconfig.json) and add `"node"` to `"types"` array in `compilerOptions`:
   ```json
   "compilerOptions": {
     "types": [
       "mocha",
       "chai",
       "node"
     ]
   }
   ```

3. **Wrap execution in async function (`main`)**:
   To avoid top-level await limitations in CommonJS environments (standard in Anchor), [create-codama-client.ts](./yeshua-escrow-program/scripts/create-codama-client.ts) should wrap async calls inside a `main` function:
   ```typescript
   const main = async () => {
       const idl = await loadAnchorIDL();
       const codama = createFromRoot(rootNodeFromAnchor(idl));
       const generatedPath = path.join("dist", "js-client");
       codama.accept(renderVisitor(generatedPath));
   };

   main().catch((error) => {
       console.error(error);
       process.exit(1);
   });
   ```

4. **Remove redundant `@ts-expect-error` directives**:
   Once TypeScript resolves types and compiles cleanly, any `// @ts-expect-error` directive will raise `TS2578 (Unused '@ts-expect-error' directive)`. Remove the comment to compile cleanly.

---

## 🔑 Program Derived Addresses (PDAs) & Vaults

The program uses PDAs for deterministic on-chain state persistence and decentralized vault custody.

### 1. Program PDA Map

| Account / State | Seeds | Purpose / Description |
| :--- | :--- | :--- |
| **GlobalState** | `[b"global-state"]` | Master state storing global configuration (admin, YESHUA mint, USDC mint, USDT mint) and stage completion flags. |
| **Stage** | `[b"stage", stage_name.as_bytes()]` <br> *e.g. `[b"stage", b"seed"]`* | Contains limits, prices, tokens sold, and vault addresses for a specific stage (Seed, Private, or Public). |
| **InvestorRegistry** | `[b"investor-registry", stage_pda.key(), investor_wallet.key()]` | Records `$YESHUA` tokens purchased by a specific wallet in a specific stage (used for exporting to Streamflow). |
| **SolVault** | `[b"sol-vault", stage_pda.key()]` | PDA acting as the vault holding SOL/lamports collected during a specific stage. |

### 2. Token Vault Map

Stablecoin vaults (USDC and USDT) for each stage are Associated Token Accounts (ATAs) derived from the stage PDA (`Stage`). This guarantees funds can only be transferred via instructions signed by the program.

*   **Stage USDC Vault:** Associated Token Account of stage PDA for USDC mint.
*   **Stage USDT Vault:** Associated Token Account of stage PDA for USDT mint.

---

### 3. Client Fetching & Checks (JS/TS)

Below is an example in TypeScript using the **Anchor** SDK to derive PDAs, fetch accounts, and check SOL/token vault balances:

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { YeshuaEscrowProgram } from "./target/types/yeshua_escrow_program";

async function verifyStageAndVaults(
  program: Program<YeshuaEscrowProgram>,
  stageName: "seed" | "private" | "public",
  usdcMint: anchor.web3.PublicKey,
  usdtMint: anchor.web3.PublicKey
) {
  const connection = program.provider.connection;

  // 1. Derive Stage PDA
  const [stagePda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("stage"), Buffer.from(stageName)],
    program.programId
  );

  // 2. Fetch Stage Account Data
  const stageData = await program.account.stage.fetch(stagePda);
  console.log(`Stage ${stageName.toUpperCase()} - Tokens Sold:`, stageData.tokensSold.toString());

  // 3. Derive USDC and USDT Vaults (ATAs of Stage PDA)
  const stageUsdcVault = getAssociatedTokenAddressSync(usdcMint, stagePda, true);
  const stageUsdtVault = getAssociatedTokenAddressSync(usdtMint, stagePda, true);

  // 4. Derive SOL Vault (PDA)
  const [solVaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("sol-vault"), stagePda.toBuffer()],
    program.programId
  );

  // 5. Check Stablecoin Balances (USDC/USDT)
  const usdcBalanceInfo = await connection.getTokenAccountBalance(stageUsdcVault);
  const usdtBalanceInfo = await connection.getTokenAccountBalance(stageUsdtVault);
  console.log(`USDC Vault Balance: $${Number(usdcBalanceInfo.value.amount) / 1e6}`);
  console.log(`USDT Vault Balance: $${Number(usdtBalanceInfo.value.amount) / 1e6}`);

  // 6. Check SOL Balance (in lamports)
  const solLamports = await connection.getBalance(solVaultPda);
  const rentExemptLimit = 1176240; // SolVault minimum rent-exempt limit
  const solAccumulated = solLamports > rentExemptLimit ? (solLamports - rentExemptLimit) / anchor.web3.LAMPORTS_PER_SOL : 0;
  console.log(`Available withdrawable SOL balance: ${solAccumulated} SOL`);

  // 7. Validate On-Chain Consistency
  if (stageData.usdcVault.toBase58() !== stageUsdcVault.toBase58() ||
      stageData.usdtVault.toBase58() !== stageUsdtVault.toBase58() ||
      stageData.solVault.toBase58() !== solVaultPda.toBase58()) {
    throw new Error("⚠️ Inconsistency Alert: Vault addresses do not match registered records!");
  }
  
  console.log("✅ Verifications completed successfully.");
}
```

---

## 📋 Data Export for Vesting (Streamflow)

To facilitate bulk linear vesting creation on **Streamflow** manually or programmatically, the program records tokens bought per wallet in a unique registry PDA per investor per round (stage).

### Structure of `InvestorRegistry` PDA
* **Seeds:** `[b"investor-registry", stage_pda.key(), investor_wallet.key()]`
* **Fields:**
  * `investor` (Pubkey): Buyer wallet public key.
  * `stage` (Pubkey): Stage address invested in.
  * `tokens_bought` (u64): Amount of tokens purchased in this stage (with 9 decimals).
  * `bump` (u8): PDA bump seed.

### Fetching All Investors in JavaScript / TypeScript

You can fetch all registry PDAs created on-chain in a clean array of objects using Anchor SDK:

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "./target/types/yeshua_escrow_program";

async function exportInvestorsForVesting(program: Program<YeshuaEscrowProgram>) {
  // 1. Fetch all InvestorRegistry accounts created in contract
  const investorRegistries = await program.account.investorRegistry.all();

  // 2. Map data to clean structured array
  const investorsList = investorRegistries.map((item) => ({
    wallet: item.account.investor.toBase58(),
    stage: item.account.stage.toBase58(), // Identifies stage
    tokens_raw: item.account.tokensBought.toString(), // u64 with 9 decimals (for Streamflow CSV or API)
    tokens_formatted: Number(item.account.tokensBought.toString()) / 1e9 // Formatted decimal value
  }));

  console.log("Exportable investor list for Streamflow:");
  console.log(JSON.stringify(investorsList, null, 2));

  return investorsList;
}
```

> [!TIP]
> Streamflow supports bulk vesting imports via **CSV** files. You can export this array directly to CSV format with `wallet` and `tokens` columns for immediate upload into Streamflow dApp UI.

### 🛡️ Streamflow Vesting NFT Mechanism
When a vesting contract is created on Streamflow:
1. **On-Chain Representation:** Streamflow automatically mints a **Vesting NFT** for each investor into their wallet.
2. **Real-Time View:** Investors view and manage release streams directly from Streamflow dashboard.
3. **Direct Claims:** NFT holder claims unlocked tokens on demand.
4. **Transferability:** Depending on configuration, NFTs can be transferable or non-transferable.

### 💻 Command-Line Script Execution

We provide a ready-to-run execution script connecting to local validator:

* **Script:** [getInvestorRegistry.ts](./yeshua-escrow-program/scripts/getInvestorRegistry.ts)
* **Execution Command:**
  ```bash
  npx ts-node scripts/getInvestorRegistry.ts
  ```

This script prints a structured table showing registry PDA addresses, investor wallets, invested stages, and total tokens.

---

## 🚀 Production Deployment Guide (Mainnet)

To deploy presale program safely to Mainnet-Beta:

### 1. Validate Oracle Security (Pyth)
*   **Current State:** `MAXIMUM_AGE` in [buy.rs](./yeshua-escrow-program/programs/yeshua-escrow-program/src/instructions/buy.rs) is set to **60 seconds**:
    ```rust
    pub const MAXIMUM_AGE: u64 = 60; // 1 minute in production
    ```
*   *Note: Maintain this 60 or 120 second limit to prevent stale oracle latency/arbitrage exploits.*

### 2. Generate and Configure New Program ID
1.  Generate new program keypair:
    ```bash
    solana-keygen new -o target/deploy/yeshua_escrow_program-keypair.json
    ```
2.  Get public key (new Program ID):
    ```bash
    solana address -k target/deploy/yeshua_escrow_program-keypair.json
    ```
3.  Update Program ID in:
    *   `programs/yeshua-escrow-program/src/lib.rs` macro `declare_id!("YOUR_NEW_PROGRAM_ID");`.
    *   `Anchor.toml` under target cluster section (e.g. `[programs.mainnet]`).
4.  Optionally sync keys automatically:
    ```bash
    anchor keys sync
    ```

### 3. Build and Deploy

#### Option A: Standard CLI Deployment
1.  Build verifiable binary:
    ```bash
    anchor build --verifiable
    ```
2.  Deploy to selected network using authority keypair:
    ```bash
    anchor deploy --provider.cluster mainnet --program-keypair target/deploy/yeshua_escrow_program-keypair.json
    ```

#### Option B: Declarative Surfpool Deployment (IaC)
1.  Ensure Surfpool is installed (`snap install surfpool` or `brew install txtx/taps/surfpool`).
2.  Update signer & payer keys in `runbooks/deployment/signers.mainnet.tx`.
3.  Execute deployment runbook:
    ```bash
    surfpool run deployment --environment mainnet
    ```

### 4. Immediate Initialization (Anti Front-running Protection)
*   **Mandatory action:** Immediately post-deployment, execute `init_global` transaction to initialize contract state and bind official Admin multisig.
    *If omitted, a third party could initialize the contract with their wallet as admin.*

### 5. Whitelist Setup in `$YESHUA` Token Transfer Hook
*   The `$YESHUA` token (Token-2022) enforces a 2% supply Wallet Cap.
*   Ensure **Staking Contract** vaults and **Streamflow Vesting** PDAs/contracts are added to `$YESHUA` Transfer Hook exemption list to prevent transfer blocks.

---

## 🔒 Applied Security Standards

1. **PDA Isolation:** All funding vaults are associated accounts of stage PDAs. No funds are stored in personal admin wallets.
2. **Checked Math:** All arithmetic uses Rust checked math (`checked_mul`, `checked_div`, `checked_add`) to prevent overflow/underflow exploits.
3. **Signature Validation:** Admin operations require `GlobalState.admin` signature and are validated at runtime via `#[account(constraint = ...)]`.
4. **Mint & Owner Checks:** Payment tokens strictly validate Mint match with official USDC/USDT and owner match with transaction Signer.