# 🛡️ Yeshua Escrow - Solana Program

Bienvenido al repositorio oficial del **Contrato Inteligente de Preventa (Escrow) del Proyecto Yeshua**, diseñado y desarrollado bajo el framework **Anchor v0.32.1** para la blockchain de Solana.

Este contrato gestiona las fases de preventa (Seed, Private y Public) de forma descentralizada y segura, recibiendo contribuciones en **USDC** o **USDT** y controlando los límites individuales y globales según los parámetros definidos en el Whitepaper de Tokenomics del Proyecto Yeshua.

---

## 🏗️ Arquitectura Modular del Proyecto

Siguiendo las mejores prácticas de ingeniería del ecosistema Solana, el programa ha sido refactorizado y modularizado por completo. Esto separa de forma limpia el punto de entrada de la lógica de negocio, mejorando la mantenibilidad, legibilidad y facilitando futuras auditorías.

A continuación se detalla la estructura del código en `programs/yeshua-escrow-program/src/`:

```text
src/
├── lib.rs                   # Enrutador principal y declaración de módulos de Anchor
├── errors.rs                # Definición de todos los errores personalizados (ErrorCode)
├── state/                   # Cuentas persistidas en la blockchain (Modelos de Datos)
│   ├── mod.rs               # Re-exportador de submódulos de estado
│   ├── global_state.rs      # Estructura del estado maestro (GlobalState)
│   └── stage.rs             # Parámetros y estadísticas de cada etapa de preventa (Stage)
└── instructions/            # Lógica y validación de contextos de cuentas
    ├── mod.rs               # Re-exportador de submódulos de instrucciones
    ├── init_global.rs       # Inicialización del sistema, etapas y creación de bóvedas
    ├── buy.rs               # Compra de tokens en Seed, Private y Public con USDC/USDT
    └── admin.rs             # Funciones de control administrativo (activar/finalizar etapas)
```

### 🗺️ Diagrama de Relaciones de Componentes

El flujo de ejecución y las dependencias del contrato se estructuran de la siguiente manera:

```mermaid
graph TD
    %% Estilos de Nodos
    classDef main fill:#3f51b5,stroke:#333,stroke-width:2px,color:#fff;
    classDef logic fill:#00bcd4,stroke:#333,stroke-width:1px,color:#fff;
    classDef state fill:#4caf50,stroke:#333,stroke-width:1px,color:#fff;
    classDef err fill:#f44336,stroke:#333,stroke-width:1px,color:#fff;

    subgraph Entrada
        lib[lib.rs]:::main
    end

    subgraph Errores
        errors[errors.rs]:::err
    end

    subgraph Estado y Cuentas
        mod_state[state/mod.rs]:::state
        global_state[state/global_state.rs]:::state
        stage_state[state/stage.rs]:::state
    end

    subgraph Lógica de Negocio
        mod_inst[instructions/mod.rs]:::logic
        init_global[instructions/init_global.rs]:::logic
        buy[instructions/buy.rs]:::logic
        admin[instructions/admin.rs]:::logic
    end

    %% Relaciones
    lib --> mod_inst
    lib --> mod_state
    lib --> errors
    
    mod_state --> global_state
    mod_state --> stage_state

    mod_inst --> init_global
    mod_inst --> buy
    mod_inst --> admin

    %% Accesos de Datos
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

## 💾 Desglose de Módulos

### 1. `lib.rs` (Router Principal)
Es el único punto de entrada del programa. No contiene lógica de negocio pesada, sino que expone las funciones públicas de Solana y redirige los contextos (`Context<T>`) directamente a los archivos específicos de la carpeta `instructions/`.

### 2. `errors.rs` (Control de Errores)
Define el enum `ErrorCode` con mensajes descriptivos. Esto asegura que cualquier validación fallida en el lado del cliente (o tests) lance un error legible indicando exactamente la regla de negocio que se rompió (ej. límite de compra excedido, etapa inactiva, etc.).

### 3. `state/` (Persistencia en Cadena)
*   **`global_state.rs`:** Custodia la dirección del `admin` (multisig / keypair), los mints oficiales de la red (YESHUA, USDC, USDT) y los estados globales de finalización de las etapas.
*   **`stage.rs`:** Define la estructura `Stage` para modelar de forma genérica los parámetros de las tres rondas de preventa. Esto incluye precios, asignación de tokens, montos mínimos/máximos de compra y las direcciones de las bóvedas de USDC, USDT y SOL asociadas a esa PDA.

### 4. `instructions/` (Validaciones y Transacciones)
*   **`init_global.rs`:** Configura el estado global del sistema e inicializa en una sola transacción las 3 PDAs de las etapas (`seed_stage`, `private_stage`, `public_stage`) y crea sus respectivas cuentas asociadas de token (bóvedas) para recibir USDC, USDT y SOL.
*   **`buy.rs`:** Contiene los manejadores de compra con stablecoins (`buy_seed_usdc`, `buy_seed_usdt`, `buy_private_usdc`, `buy_private_usdt`, `buy_public_usdc`, `buy_public_usdt`) y con SOL (`buy_seed_sol`, `buy_private_sol`, `buy_public_sol` utilizando el oráculo de Pyth para la cotización en tiempo real).
    
    A diferencia de los modelos tradicionales, las funciones de compra ahora reciben como parámetro de entrada la **cantidad exacta de tokens a comprar** (`tokens_to_buy`), y es el contrato inteligente el que calcula dinámicamente el total a pagar (USDC/USDT o SOL). El proceso valida:
    1. Que la etapa solicitada esté activa y no finalizada.
    2. Que la etapa anterior haya concluido (en el caso de Private y Public).
    3. Que queden suficientes tokens en la asignación de la ronda, limitando la compra al remanente si es necesario.
    4. El costo total equivalente en USD con 6 decimales y que cumpla con los límites de compra mínima y máxima de la etapa.
    5. Transfiere la cantidad correcta de stablecoins (USDC/USDT) o calcula y transfiere los lamports de SOL exactos del inversor a la bóveda.

*   **`admin.rs`:** Permite al administrador activar manualmente cualquiera de las etapas para flexibilizar la transición de fases si se requiriera.

---

## 📈 Parámetros de Negocio por Fase (Whitepaper)

La preventa de Yeshua consta de tres rondas con parámetros fijos configurados automáticamente al inicializar:

| Fase | Precio Token ($YESHUA) | Asignación de Tokens | Compra Mínima | Compra Máxima |
| :--- | :--- | :--- | :--- | :--- |
| **Seed** | $0.002 | 44,850,000 | $1,000 USD | $25,000 USD |
| **Private** | $0.004 | 104,650,000 | $250 USD | $10,000 USD |
| **Public** | $0.006 | 149,500,000 | $50 USD | $5,000 USD |

> [!NOTE]
> Todos los precios y límites de compra se evalúan con una precisión de 6 decimales para alinearse directamente con USDC y USDT. Para compras con SOL, el contrato consulta el precio del feed en tiempo real a través de Pyth Network on-chain. Los tokens `$YESHUA` se manejan a 9 decimales (granularidad estándar de Solana SPL).

> [!IMPORTANT]
> El contrato valida con rigurosidad la secuencialidad de las rondas: para poder comprar en **Private** es requisito indispensable que **Seed** haya finalizado (estado `seed_finished` en True). De la misma manera, para comprar en **Public** es obligatorio que **Private** haya finalizado (`private_finished` en True).

---

## 🛠️ Comandos de Desarrollo y Verificación

Para trabajar en este repositorio, asegúrate de tener instalados **Rust**, **Solana CLI** y **Anchor**.

### 1. Clonar e Instalar Dependencias
```bash
cd yeshua-escrow-program
yarn install
```

### 2. Compilar el Programa
Asegúrate de estar en el directorio `yeshua-escrow-program/` (donde se encuentra `Anchor.toml`). Para verificar la compilación y generar los tipos de TypeScript (IDL):
```bash
anchor build
```

### 3. Ejecutar Pruebas Automatizadas
Desde la carpeta `yeshua-escrow-program/`, ejecuta la suite de pruebas en Mocha/TypeScript para verificar de extremo a extremo la lógica financiera y las restricciones del administrador:
```bash
anchor test
```

> [!TIP]
> Si deseas ejecutar los tests de manera más rápida sin levantar de cero el validador de Solana (en caso de tener uno corriendo en segundo plano):
> `anchor test --skip-local-validator`

### 4. Generar Cliente Codama

El proyecto utiliza **Codama** (anteriormente Kinobi) para generar clientes ligeros de JavaScript/TypeScript adaptados al estándar de Solana Web3.js v2.0.

Para generar el cliente, ejecuta el siguiente comando desde el directorio `yeshua-escrow-program`:
```bash
source ~/.nvm/nvm.sh && npx ts-node scripts/create-codama-client.ts
```
*(Nota: Si ya tienes `node` y `ts-node` en tu `PATH` global, puedes omitir la parte de `source ~/.nvm/nvm.sh` y ejecutar directamente `npx ts-node scripts/create-codama-client.ts`).*

#### 🚨 Solución a Problemas Comunes de Compilación (Troubleshooting)

Si al intentar ejecutar el script de generación del cliente de Codama te encuentras con errores de compilación similares a:
- **`Cannot find module 'path' or its corresponding type declarations`** / **`Cannot find module 'fs'`**
- **`Top-level 'await' expressions are only allowed when...`**
- **`error TS2578: Unused '@ts-expect-error' directive.`**

Sigue esta guía paso a paso para solucionarlos:

1. **Instalar los tipos de Node.js**:
   Asegúrate de tener instalados los tipos de Node en el proyecto como dependencia de desarrollo:
   ```bash
   yarn add -D @types/node
   ```

2. **Habilitar los tipos de Node en `tsconfig.json`**:
   Abre [tsconfig.json](./yeshua-escrow-program/tsconfig.json) y añade `"node"` al arreglo de `"types"` dentro de `compilerOptions`:
   ```json
   "compilerOptions": {
     "types": [
       "mocha",
       "chai",
       "node"
     ]
   }
   ```

3. **Envolver la ejecución en una función asíncrona (`main`)**:
   Para evitar problemas de soporte de *Top-level await* en entornos CommonJS (estándar en Anchor), el script [create-codama-client.ts](./yeshua-escrow-program/scripts/create-codama-client.ts) debe envolver sus llamadas asíncronas dentro de una función `main`:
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

4. **Remover directivas `@ts-expect-error` redundantes**:
   Una vez que TypeScript tiene acceso a las declaraciones de tipos correctas y el archivo compila sin problemas, la directiva `// @ts-expect-error` que estuviera silenciando errores anteriores causará un error `TS2578 (Unused '@ts-expect-error' directive)`. Remueve el comentario para que compile limpiamente.

---

## 🔑 Direcciones Derivadas del Programa (PDAs) y Bóvedas (Vaults)

El programa utiliza PDAs (Program Derived Addresses) para la persistencia del estado en cadena de forma determinista y para la custodia descentralizada de fondos (bóvedas).

### 1. Mapa de PDAs del Programa

| Cuenta / Estado | Semillas (Seeds) | Propósito / Descripción |
| :--- | :--- | :--- |
| **GlobalState** | `[b"global-state"]` | Estado maestro que almacena la configuración global (admin, YESHUA mint, USDC mint, USDT mint) y el estado de finalización de las rondas. |
| **Stage** | `[b"stage", nombre_etapa.as_bytes()]` <br> *Ej: `[b"stage", b"seed"]`* | Contiene los límites, precios, tokens vendidos y direcciones de las bóvedas para una etapa específica (Seed, Private o Public). |
| **InvestorRegistry** | `[b"investor-registry", stage_pda.key(), wallet_inversor.key()]` | Registra los tokens `$YESHUA` comprados por una wallet específica en una etapa específica (usado para exportar a Streamflow). |
| **SolVault** | `[b"sol-vault", stage_pda.key()]` | PDA que actúa como la bóveda y custodia el balance en SOL/lamports recaudado en una etapa específica. |

### 2. Mapa de Bóvedas de Tokens (Vaults)

Las bóvedas de stablecoins (USDC y USDT) de cada etapa son Cuentas de Tokens Asociadas (ATA) derivadas a partir de la PDA de la etapa (`Stage`). Esto garantiza que los fondos solo puedan transferirse mediante instrucciones firmadas por el programa.

*   **USDC Vault de la Etapa:** Cuenta de token asociada de la PDA de la etapa para la mint de USDC.
*   **USDT Vault de la Etapa:** Cuenta de token asociada de la PDA de la etapa para la mint de USDT.

---

### 3. Fetch y Comprobaciones en Cliente (JS/TS)

A continuación se muestra un ejemplo en TypeScript utilizando el SDK de **Anchor** para derivar las PDAs, hacer fetch de las cuentas y comprobar los balances tanto de SOL como de los tokens en las bóvedas:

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

  // 1. Derivar PDA de la Etapa (Stage)
  const [stagePda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("stage"), Buffer.from(stageName)],
    program.programId
  );

  // 2. Hacer fetch de los datos de la Etapa
  const stageData = await program.account.stage.fetch(stagePda);
  console.log(`Etapa ${stageName.toUpperCase()} - Tokens Vendidos:`, stageData.tokensSold.toString());

  // 3. Derivar Bóvedas de USDC y USDT (ATAs del Stage PDA)
  const stageUsdcVault = getAssociatedTokenAddressSync(usdcMint, stagePda, true);
  const stageUsdtVault = getAssociatedTokenAddressSync(usdtMint, stagePda, true);

  // 4. Derivar Bóveda de SOL (PDA)
  const [solVaultPda] = anchor.web3.PublicKey.findProgramAddressSync(
    [Buffer.from("sol-vault"), stagePda.toBuffer()],
    program.programId
  );

  // 5. Comprobar saldos de stablecoins (USDC/USDT)
  const usdcBalanceInfo = await connection.getTokenAccountBalance(stageUsdcVault);
  const usdtBalanceInfo = await connection.getTokenAccountBalance(stageUsdtVault);
  console.log(`Balance USDC en Bóveda: $${Number(usdcBalanceInfo.value.amount) / 1e6}`);
  console.log(`Balance USDT en Bóveda: $${Number(usdtBalanceInfo.value.amount) / 1e6}`);

  // 6. Comprobar saldo de SOL (en lamports)
  const solLamports = await connection.getBalance(solVaultPda);
  const rentExemptLimit = 1176240; // Renta mínima exenta de SolVault
  const solAcumulado = solLamports > rentExemptLimit ? (solLamports - rentExemptLimit) / anchor.web3.LAMPORTS_PER_SOL : 0;
  console.log(`Balance SOL acumulado disponible para retirar: ${solAcumulado} SOL`);

  // 7. Validar consistencia on-chain
  if (stageData.usdcVault.toBase58() !== stageUsdcVault.toBase58() ||
      stageData.usdtVault.toBase58() !== stageUsdtVault.toBase58() ||
      stageData.solVault.toBase58() !== solVaultPda.toBase58()) {
    throw new Error("⚠️ Alerta de inconsistencia: ¡Las direcciones de las bóvedas no coinciden con las registradas!");
  }
  
  console.log("✅ Verificaciones completadas exitosamente.");
}
```

---

## 📋 Exportación de Datos para Vesting (Streamflow)

Para facilitar la creación masiva del vesting lineal en **Streamflow** de forma manual o programática, el programa registra los tokens comprados por cada wallet en una PDA de registro única por inversor y por ronda (etapa).

### Estructura de la PDA `InvestorRegistry`
* **Semillas (Seeds):** `[b"investor-registry", stage_pda.key(), wallet_del_inversor.key()]`
* **Campos:**
  * `investor` (Pubkey): Clave pública de la wallet del comprador.
  * `stage` (Pubkey): Dirección de la ronda en la que invirtió.
  * `tokens_bought` (u64): Cantidad de tokens comprados en esta etapa específica (con 9 decimales).
  * `bump` (u8): El factor de desvío de la PDA.

### ¿Cómo hacer Fetch de todos los inversores en JavaScript / TypeScript?

Puedes obtener todas las PDAs de registro creadas en la blockchain en un solo array estructurado de objetos ejecutando el siguiente fragmento en tu frontend o script de Node.js usando el SDK de Anchor:

```typescript
import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { YeshuaEscrowProgram } from "./target/types/yeshua_escrow_program";

async function exportInvestorsForVesting(program: Program<YeshuaEscrowProgram>) {
  // 1. Obtener todas las cuentas de tipo InvestorRegistry creadas en el contrato
  const investorRegistries = await program.account.investorRegistry.all();

  // 2. Mapear los datos a un array limpio estructurado
  const investorsList = investorRegistries.map((item) => ({
    wallet: item.account.investor.toBase58(),
    stage: item.account.stage.toBase58(), // Identifica a qué ronda pertenece
    tokens_raw: item.account.tokensBought.toString(), // en u64 con 9 decimales (para Streamflow CSV o API)
    tokens_formatted: Number(item.account.tokensBought.toString()) / 1e9 // Formateado a valor decimal normal
  }));

  console.log("Listado de inversores exportable para Streamflow:");
  console.log(JSON.stringify(investorsList, null, 2));

  return investorsList;
}
```

> [!TIP]
> Streamflow permite la importación masiva de vestings mediante archivos **CSV**. Puedes exportar este array directamente a formato CSV con columnas `wallet` y `tokens` para cargarlo instantáneamente en la interfaz dApp de Streamflow de manera manual o automatizada.

### 🛡️ Mecanismo de Vesting NFT en Streamflow
Al crearse un contrato de vesting en Streamflow (utilizando la lista de inversores exportada de la preventa):
1. **Representación On-Chain:** Streamflow acuña automáticamente un **Vesting NFT** para cada inversor y lo deposita en su billetera.
2. **Consulta en Tiempo Real:** El inversor puede visualizar e interactuar con su flujo de liberación de tokens directamente desde el dashboard de Streamflow.
3. **Reclamos directos:** El poseedor del NFT reclama sus tokens desbloqueados en caliente.
4. **Transferibilidad:** Según la configuración seleccionada al crear el vesting, el NFT puede ser transferible (permitiendo ceder el derecho a los tokens bloqueados restantes) o no transferible (vinculado permanentemente al inversor original).

### 💻 Ejecución del Script de Consulta en Terminal

Hemos creado un script ejecutable listo para usar que realiza esta consulta directamente desde tu terminal conectándose al validador local de Solana:

* **Script:** [getInvestorRegistry.ts](./yeshua-escrow-program/scripts/getInvestorRegistry.ts)
* **Comando de ejecución:**
  ```bash
  npx ts-node scripts/getInvestorRegistry.ts
  ```

Este script imprimirá una tabla estructurada por consola mostrando las direcciones de las PDAs del registro, las billeteras de los inversores, las etapas en las que invirtieron y el total de tokens correspondientes de forma clara.

---

## 🚀 Guía de Despliegue a Producción (Mainnet)

Para desplegar de forma segura el programa de preventa en la red principal (Mainnet-Beta), es crucial seguir los siguientes pasos técnicos para evitar fallos de seguridad y vulnerabilidades:

### 1. Validar la Seguridad del Oráculo (Pyth)
*   **Estado Actual:** En el código actual, la constante `MAXIMUM_AGE` en [buy.rs](./yeshua-escrow-program/programs/yeshua-escrow-program/src/instructions/buy.rs) ya se encuentra establecida en su límite seguro de **60 segundos** para producción:
    ```rust
    pub const MAXIMUM_AGE: u64 = 60; // 1 minuto en producción
    ```
*   *Nota: Asegúrate de mantener este valor de 60 o 120 segundos para prevenir exploits de latencia o arbitraje de precios por oráculos desactualizados en Mainnet.*

### 2. Generar y Configurar un Nuevo Program ID
Para cada despliegue oficial o nueva instancia:
1.  Genera una nueva llave para el programa:
    ```bash
    solana-keygen new -o target/deploy/yeshua_escrow_program-keypair.json
    ```
2.  Obtén la dirección pública de la llave generada (este será tu nuevo Program ID):
    ```bash
    solana address -k target/deploy/yeshua_escrow_program-keypair.json
    ```
3.  Actualiza el Program ID en:
    *   `programs/yeshua-escrow-program/src/lib.rs` en la macro `declare_id!("TU_NUEVO_PROGRAM_ID");`.
    *   `Anchor.toml` bajo la sección del cluster correspondiente (ej. `[programs.mainnet]`).
4.  Opcionalmente, sincroniza las claves en los archivos Rust de forma automática ejecutando:
    ```bash
    anchor keys sync
    ```

### 3. Compilar y Desplegar

#### Opción A: Despliegue Estándar (CLI)
1.  Compila el contrato en modo verifiable para permitir la verificación pública del código en Solana:
    ```bash
    anchor build --verifiable
    ```
2.  Despliega el programa en la red seleccionada usando tu llave de autoridad de despliegue:
    ```bash
    anchor deploy --provider.cluster mainnet --program-keypair target/deploy/yeshua_escrow_program-keypair.json
    ```

#### Opción B: Despliegue con Surfpool (Declarativo / IaC)
Este repositorio cuenta con soporte nativo para **Surfpool**. Si prefieres automatizar el despliegue usando runbooks:
1.  Asegúrate de tener instalado Surfpool en tu sistema (`snap install surfpool` o `brew install txtx/taps/surfpool`).
2.  Modifica las llaves del firmante y del pagador en `runbooks/deployment/signers.mainnet.tx`.
3.  Ejecuta el runbook de despliegue declarativo:
    ```bash
    surfpool run deployment --environment mainnet
    ```

### 4. Inicialización Inmediata (Protección Anti Front-running)
*   **Acción obligatoria:** Inmediatamente después de desplegar el código on-chain, ejecuta la transacción `init_global` para inicializar el estado del contrato y vincular la dirección del Administrador oficial (Multisig).
    *Si omites este paso inmediato, un tercero podría inicializar el contrato con su propia wallet como admin.*

### 5. Configuración de Whitelists en el Transfer Hook del Token `$YESHUA`
*   El token `$YESHUA` (Token-2022) implementa un límite máximo de posesión (Wallet Cap del 2% del supply).
*   Aunque el Escrow no resguarda tokens `$YESHUA` (los registra en `InvestorRegistry` y se envían a Streamflow), asegúrate de agregar las direcciones del **Staking Contract** (bóvedas de staking) y de las PDAs / contratos de **Streamflow (Vesting)** en la lista blanca de exenciones del *Transfer Hook* del token `$YESHUA` para evitar que las transferencias masivas se bloqueen.

---

## 🔒 Estándares de Seguridad Aplicados

1. **Aislamiento mediante PDAs:** Toda bóveda de fondos es una cuenta asociada a la PDA de su respectiva etapa. Ningún fondo es custodiado en wallets personales directas de la administración durante la venta.
2. **Checked Math:** Todas las multiplicaciones y divisiones para calcular la cantidad de tokens a comprar están protegidas con operadores checked de Rust (`checked_mul`, `checked_div`, `checked_add`), evitando desbordamientos aritméticos (*overflows* / *underflows*).
3. **Validación de Firmas:** Las acciones administrativas requieren la firma de la clave definida en `GlobalState.admin` y son validadas en tiempo de ejecución por Anchor mediante restricciones de cuenta `#[account(constraint = ...)]`.
4. **Validación de Mints y Propietarios:** Los inputs de tokens de los inversores pasan por estrictas validaciones para confirmar que el Mint coincide con USDC/USDT oficial y el owner coincide con el Signer de la transacción, mitigando ataques de suplantación.