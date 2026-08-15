import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "../target/types/yeshua_escrow_program";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const rpcUrl = "http://127.0.0.1:8899";
  const connection = new anchor.web3.Connection(rpcUrl, "confirmed");

  // Safe fallback in case a local keypair is not configured
  let wallet;
  try {
    wallet = anchor.Wallet.local();
  } catch {
    wallet = new anchor.Wallet(anchor.web3.Keypair.generate());
  }

  const provider = new anchor.AnchorProvider(connection, wallet, {
    commitment: "confirmed",
  });
  anchor.setProvider(provider);

  // Instantiate program using local IDL
  const idl = require("../target/idl/yeshua_escrow_program.json");
  const program = new Program<YeshuaEscrowProgram>(idl, provider);

  console.log("Connected to Localnet at:", rpcUrl);
  console.log("Program ID:", program.programId.toBase58());
  console.log("Fetching investor registries...");

  try {
    // Fetch all stages to map PDAs to their names
    const stages = await program.account.stage.all();
    const stageMap = new Map<string, string>();
    for (const stage of stages) {
      const cleanName = stage.account.name
        .replace(/\u0000/g, "")
        .trim()
        .toLowerCase();
      stageMap.set(stage.publicKey.toBase58(), cleanName);
    }

    const registries = await program.account.investorRegistry.all();
    if (registries.length === 0) {
      console.log(
        "No InvestorRegistry records found in localnet."
      );
      return;
    }

    const mappedList = registries.map((item) => {
      const stagePda = item.account.stage.toBase58();
      const stageName =
        stageMap.get(stagePda) || `unknown-${stagePda.substring(0, 6)}`;
      return {
        registryPda: item.publicKey.toBase58(),
        wallet: item.account.investor.toBase58(),
        stage: stageName,
        tokens_raw: item.account.tokensBought.toString(),
        tokens_formatted: Number(item.account.tokensBought.toString()) / 1e9,
      };
    });

    console.log(
      `\n=================== INVESTOR REGISTRIES (${mappedList.length}) ===================`
    );
    console.table(mappedList);
    console.log(
      "=======================================================================\n"
    );

    // Group registries by stage
    const registriesByStage = new Map<
      string,
      Array<{ wallet: string; tokens_raw: string }>
    >();
    for (const item of mappedList) {
      if (!registriesByStage.has(item.stage)) {
        registriesByStage.set(item.stage, []);
      }
      registriesByStage.get(item.stage)!.push({
        wallet: item.wallet,
        tokens_raw: item.tokens_raw,
      });
    }

    // Generate CSV files for each stage inside scripts/csv/
    const outputDir = path.join(__dirname, "csv");
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    for (const [stageName, items] of registriesByStage.entries()) {
      const fileName = `${stageName}-stage-vesting-upload.csv`;
      const csvLines = [
        "Amount,Wallet Address,Title,Email,Comment (ignored column)",
      ];
      for (const item of items) {
        csvLines.push(`${item.tokens_raw},${item.wallet},,,`);
      }
      const fileContent = csvLines.join("\n") + "\n";
      const filePath = path.join(outputDir, fileName);
      fs.writeFileSync(filePath, fileContent, "utf8");
      console.log(
        `Created CSV file: scripts/csv/${fileName} with ${items.length} records.`
      );
    }
  } catch (error) {
    console.error("Error fetching registries:", error);
  }
}

main();
