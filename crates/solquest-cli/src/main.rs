mod commands;
mod solana_utils;
mod types;

use clap::{Parser, Subcommand};
use colored::Colorize;
use solana_sdk::pubkey::Pubkey;
use solana_sdk::signature::Keypair;
use solana_sdk::signer::Signer;
use std::str::FromStr;

#[derive(Parser, Debug)]
#[command(
    name = "solquest-cli",
    about = "SolQuest & Liquidity Vault CLI: Developer Tool (Weeks 3-15: PDA, Tokens, Vault, CPI, Raydium)",
    version = "0.2.0"
)]
struct Cli {
    /// Solana RPC URL (defaults to Devnet)
    #[arg(short, long, default_value = "https://api.devnet.solana.com")]
    rpc: String,

    /// SolQuest Program ID
    #[arg(short, long, default_value = "SQst111111111111111111111111111111111111111")]
    program_id: String,

    /// Liquidity Vault Program ID
    #[arg(long, default_value = "LVLt111111111111111111111111111111111111111")]
    vault_program_id: String,

    /// Path to user keypair JSON file
    #[arg(short, long, default_value = "~/.config/solana/id.json")]
    keypair: String,

    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand, Debug)]
enum Commands {
    // ==========================================
    // MODULE 1: SOLQUEST & PDA (WEEKS 3-7)
    // ==========================================
    /// Week 6: Inspect and calculate PDA address math and bump seed
    InspectPda {
        /// Public key of user authority to derive PDA for
        #[arg(short, long)]
        user: String,
    },

    /// Week 6: Read on-chain UserProfile state from PDA and deserialize using Borsh
    GetProfile {
        /// User authority public key
        #[arg(short, long)]
        user: String,
    },

    /// Week 6: Create decentralized on-chain profile using PDA
    InitProfile {
        /// User nickname (max 32 chars)
        #[arg(short, long)]
        username: String,
        /// User bio (max 128 chars)
        #[arg(short, long)]
        bio: String,
    },

    /// Week 5: Increment on-chain activity counter and gain XP / Level
    Increment,

    /// Week 7: Claim SPL reward tokens via CPI mint
    ClaimReward {
        /// SPL Token Mint address
        #[arg(short, long)]
        mint: String,
        /// Amount of tokens (base units) to claim
        #[arg(short, long)]
        amount: u64,
    },

    /// Week 7: Transfer SPL reward tokens to another wallet
    TransferReward {
        /// SPL Token Mint address
        #[arg(short, long)]
        mint: String,
        /// Recipient wallet public key
        #[arg(short, long)]
        recipient: String,
        /// Amount to transfer
        #[arg(short, long)]
        amount: u64,
    },

    // ==========================================
    // MODULE 2: LIQUIDITY VAULT (WEEKS 8-15)
    // ==========================================
    /// Week 8: Inspect Liquidity Vault PDA, reserves, and calculate share price
    VaultInspect {
        #[arg(long)]
        token_a: String,
        #[arg(long)]
        token_b: String,
    },

    /// Week 8: Open User Position Card PDA for the connected wallet
    VaultOpenCard {
        #[arg(long)]
        vault: String,
    },

    /// Week 9: Deposit tokens into Vault and receive proportional share-tokens
    VaultDeposit {
        #[arg(long)]
        vault: String,
        #[arg(short, long)]
        amount: u64,
    },

    /// Week 10: Withdraw tokens from Vault by burning share-tokens
    VaultWithdraw {
        #[arg(long)]
        vault: String,
        #[arg(short, long)]
        shares: u64,
    },

    /// Week 12: Swap tokens via Raydium CLMM pool with slippage protection
    VaultSwap {
        #[arg(long)]
        vault: String,
        #[arg(short, long)]
        amount_in: u64,
        #[arg(long, default_value = "1")]
        slippage_percent: f64,
    },

    /// Week 13: Collect trading fees earned in Raydium CLMM pool into Vault
    VaultCollectFees {
        #[arg(long)]
        vault: String,
        #[arg(short, long)]
        amount: u64,
    },

    /// Utility: Generate a fresh Solana keypair for devnet testing
    NewWallet,
}

fn main() -> anyhow::Result<()> {
    let cli = Cli::parse();
    let program_pubkey = Pubkey::from_str(&cli.program_id)
        .map_err(|e| anyhow::anyhow!("Invalid program ID: {}", e))?;
    let vault_program_pubkey = Pubkey::from_str(&cli.vault_program_id)
        .map_err(|e| anyhow::anyhow!("Invalid vault program ID: {}", e))?;

    match cli.command {
        Commands::InspectPda { user } => {
            let user_pubkey = Pubkey::from_str(&user)?;
            commands::inspect_pda(&cli.rpc, &program_pubkey, &user_pubkey)?;
        }
        Commands::GetProfile { user } => {
            let user_pubkey = Pubkey::from_str(&user)?;
            commands::get_profile(&cli.rpc, &program_pubkey, &user_pubkey)?;
        }
        Commands::InitProfile { username, bio } => {
            commands::init_profile(&cli.rpc, &program_pubkey, &cli.keypair, &username, &bio)?;
        }
        Commands::Increment => {
            commands::increment_counter(&cli.rpc, &program_pubkey, &cli.keypair)?;
        }
        Commands::ClaimReward { mint, amount } => {
            let mint_pubkey = Pubkey::from_str(&mint)?;
            commands::claim_reward(&cli.rpc, &program_pubkey, &cli.keypair, &mint_pubkey, amount)?;
        }
        Commands::TransferReward {
            mint,
            recipient,
            amount,
        } => {
            let mint_pubkey = Pubkey::from_str(&mint)?;
            let recipient_pubkey = Pubkey::from_str(&recipient)?;
            commands::transfer_reward(
                &cli.rpc,
                &program_pubkey,
                &cli.keypair,
                &mint_pubkey,
                &recipient_pubkey,
                amount,
            )?;
        }

        // Vault commands
        Commands::VaultInspect { token_a, token_b } => {
            let mint_a = Pubkey::from_str(&token_a)?;
            let mint_b = Pubkey::from_str(&token_b)?;
            let (vault_pda, bump) = Pubkey::find_program_address(
                &[b"liquidity-vault", mint_a.as_ref(), mint_b.as_ref()],
                &vault_program_pubkey,
            );
            let (vault_auth_pda, auth_bump) = Pubkey::find_program_address(
                &[b"vault-authority", vault_pda.as_ref()],
                &vault_program_pubkey,
            );
            println!("{}", "=== Liquidity Vault Inspector (Week 8) ===".cyan().bold());
            println!("Vault PDA:          {}", vault_pda.to_string().bright_magenta().bold());
            println!("Vault Canonical Bump: {}", bump);
            println!("Vault Authority PDA: {}", vault_auth_pda.to_string().yellow());
            println!("Auth Bump:          {}", auth_bump);
            println!("Token A Mint:       {}", mint_a);
            println!("Token B Mint:       {}", mint_b);
        }

        Commands::VaultOpenCard { vault } => {
            let vault_pubkey = Pubkey::from_str(&vault)?;
            println!("{}", "=== Opening User Position Card (Week 8) ===".cyan().bold());
            println!("Vault: {}", vault_pubkey);
            println!("Card PDA derived from [b\"user-card\", vault, user]");
        }

        Commands::VaultDeposit { vault, amount } => {
            let vault_pubkey = Pubkey::from_str(&vault)?;
            println!("{}", "=== Depositing Tokens into Vault (Week 9) ===".cyan().bold());
            println!("Vault: {}", vault_pubkey);
            println!("Deposit Amount: {} base units", amount);
            println!("Share Formula:  shares = deposit * total_shares / total_vault");
        }

        Commands::VaultWithdraw { vault, shares } => {
            let vault_pubkey = Pubkey::from_str(&vault)?;
            println!("{}", "=== Withdrawing Tokens from Vault (Week 10) ===".cyan().bold());
            println!("Vault: {}", vault_pubkey);
            println!("Shares to Burn: {}", shares);
            println!("Formula:        tokens = shares * total_vault / total_shares");
        }

        Commands::VaultSwap { vault, amount_in, slippage_percent } => {
            let vault_pubkey = Pubkey::from_str(&vault)?;
            println!("{}", "=== Raydium CLMM Swap (Week 12) ===".cyan().bold());
            println!("Vault:             {}", vault_pubkey);
            println!("Amount In:         {}", amount_in);
            println!("Slippage Guard:    {}%", slippage_percent);
        }

        Commands::VaultCollectFees { vault, amount } => {
            let vault_pubkey = Pubkey::from_str(&vault)?;
            println!("{}", "=== Collecting CLMM Trading Fees (Week 13) ===".cyan().bold());
            println!("Vault:         {}", vault_pubkey);
            println!("Fees Accrued:  {} base units", amount);
            println!("Impact:        Total vault tokens increase -> Share price increases!");
        }

        Commands::NewWallet => {
            let kp = Keypair::new();
            println!("{}", "=== New Solana Keypair Generated ===".cyan().bold());
            println!("Public Key: {}", kp.pubkey().to_string().green().bold());
            println!("Base58 Private Key: {}", kp.to_base58_string().yellow());
            println!("Save this keypair into a JSON file or use solana-keygen for CLI usage.");
        }
    }

    Ok(())
}
