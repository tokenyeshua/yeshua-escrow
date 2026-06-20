import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "../target/types/yeshua_escrow_program";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const rpcUrl = "http://127.0.0.1:8899";
  const connection = new anchor.web3.Connection(rpcUrl, "confirmed");

  // Fallback seguro en caso de que no esté configurado un keypair local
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

  // Instanciar el programa usando el IDL local
  const idl = require("../target/idl/yeshua_escrow_program.json");
  const program = new Program<YeshuaEscrowProgram>(idl, provider);

  console.log("Conectado a Localnet en:", rpcUrl);
  console.log("Programa ID:", program.programId.toBase58());
  console.log("Obteniendo registros de inversores...");

  try {
    // Obtener todas las etapas para mapear los PDAs a sus nombres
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
        "No se encontraron registros de InvestorRegistry en localnet."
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
      `\n=================== REGISTROS DE INVERSORES (${mappedList.length}) ===================`
    );
    console.table(mappedList);
    console.log(
      "=======================================================================\n"
    );

    // Agrupar registros por etapa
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

    // Generar archivos CSV para cada etapa dentro de scripts/csv/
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
        `Creado archivo CSV: scripts/csv/${fileName} con ${items.length} registros.`
      );
    }
  } catch (error) {
    console.error("Error al obtener los registros:", error);
  }
}

main();
