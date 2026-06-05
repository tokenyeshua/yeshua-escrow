import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "../target/types/yeshua_escrow_program";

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
    const registries = await program.account.investorRegistry.all();
    if (registries.length === 0) {
      console.log("No se encontraron registros de InvestorRegistry en localnet.");
      return;
    }

    const mappedList = registries.map((item) => ({
      registryPda: item.publicKey.toBase58(),
      wallet: item.account.investor.toBase58(),
      stage: item.account.stage.toBase58(),
      tokens_raw: item.account.tokensBought.toString(),
      tokens_formatted: Number(item.account.tokensBought.toString()) / 1e9,
    }));

    console.log(`\n=================== REGISTROS DE INVERSORES (${mappedList.length}) ===================`);
    console.table(mappedList);
    console.log("=======================================================================\n");
  } catch (error) {
    console.error("Error al obtener los registros:", error);
  }
}

main();