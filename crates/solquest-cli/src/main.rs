mod commands;
mod solana_utils;
mod types;
mod vault;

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
    #[arg(short, long, default_value = "9KTUfdFjZNnaXnQ6et2foytC3xtE2fD5E12dKuDhTVyC")]
    program_id: String,

    /// Liquidity Vault Program ID
    #[arg(long, default_value = "HXHxt3fvUxSSwFiL9V13fjv6wsVgHJnS9zyq4tJumSha")]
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
            vault::inspect(&cli.rpc, &vault_program_pubkey, &mint_a, &mint_b)?;
        }
        Commands::VaultOpenCard { vault } => {
            vault::open_card(&cli.rpc, &vault_program_pubkey, &cli.keypair, &Pubkey::from_str(&vault)?)?;
        }
        Commands::VaultDeposit { vault, amount } => {
            vault::deposit(&cli.rpc, &vault_program_pubkey, &cli.keypair, &Pubkey::from_str(&vault)?, amount)?;
        }
        Commands::VaultWithdraw { vault, shares } => {
            vault::withdraw(&cli.rpc, &vault_program_pubkey, &cli.keypair, &Pubkey::from_str(&vault)?, shares)?;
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
