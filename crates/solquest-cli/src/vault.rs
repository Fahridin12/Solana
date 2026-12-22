//! Liquidity Vault commands (weeks 8-10). Swaps and CLMM positions need Raydium accounts
//! that are easier to collect in TypeScript: see scripts/demo.ts and the site.
use anyhow::{Context, Result};
use borsh::{BorshDeserialize, BorshSerialize};
use colored::Colorize;
use solana_sdk::{
    instruction::{AccountMeta, Instruction},
    pubkey::Pubkey,
    signature::Signer,
    system_program,
};
use spl_associated_token_account::{
    get_associated_token_address, instruction::create_associated_token_account_idempotent,
};

use crate::commands::send_and_confirm_tx;
use crate::solana_utils::{create_rpc_client, get_anchor_discriminator, load_keypair};

/// Mirror of the on-chain VaultState account
#[derive(BorshSerialize, BorshDeserialize, Debug)]
pub struct VaultState {
    pub admin: Pubkey,
    pub token_a_mint: Pubkey,
    pub token_b_mint: Pubkey,
    pub share_mint: Pubkey,
    pub vault_token_a: Pubkey,
    pub vault_token_b: Pubkey,
    pub pool_state: Pubkey,
    pub total_vault_tokens: u64,
    pub total_vault_tokens_b: u64,
    pub total_shares: u64,
    pub in_clmm_position: bool,
    pub tick_lower: i32,
    pub tick_upper: i32,
    pub position_nft_mint: Pubkey,
    pub position_amount_a: u64,
    pub position_amount_b: u64,
    pub total_fees_earned: u64,
    pub total_fees_earned_b: u64,
    pub bump: u8,
    pub vault_auth_bump: u8,
    pub share_mint_bump: u8,
}

fn fetch_vault(rpc_url: &str, vault: &Pubkey) -> Result<VaultState> {
    let data = create_rpc_client(rpc_url)
        .get_account_data(vault)
        .context(format!("Vault {} not found", vault))?;
    let mut body = data.get(8..).context("Vault account is too short")?;
    VaultState::deserialize(&mut body).context("Failed to deserialize VaultState")
}

fn user_card(program_id: &Pubkey, vault: &Pubkey, user: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"user-card", vault.as_ref(), user.as_ref()], program_id).0
}

fn authority(program_id: &Pubkey, vault: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[b"vault-authority", vault.as_ref()], program_id).0
}

fn data(name: &str, amount: u64) -> Vec<u8> {
    let mut data = get_anchor_discriminator(name).to_vec();
    data.extend_from_slice(&amount.to_le_bytes());
    data
}

/// Week 8: derive the PDAs and print the on-chain state
pub fn inspect(rpc_url: &str, program_id: &Pubkey, mint_a: &Pubkey, mint_b: &Pubkey) -> Result<()> {
    let (vault, bump) = Pubkey::find_program_address(
        &[b"liquidity-vault", mint_a.as_ref(), mint_b.as_ref()],
        program_id,
    );
    println!("{}", "=== Liquidity Vault ===".cyan().bold());
    println!("Vault PDA:      {} (bump {})", vault.to_string().bright_magenta(), bump);
    println!("Authority PDA:  {}", authority(program_id, &vault));

    let s = fetch_vault(rpc_url, &vault)?;
    let units = |v: u64| v as f64 / 1e6;
    println!("Admin:          {}", s.admin);
    println!("Share mint:     {}", s.share_mint);
    println!("Raydium pool:   {}", s.pool_state);
    println!("Reserves:       {} A + {} B", units(s.total_vault_tokens), units(s.total_vault_tokens_b));
    println!("Shares:         {}", units(s.total_shares));
    println!("Fees collected: {} A + {} B", units(s.total_fees_earned), units(s.total_fees_earned_b));
    if s.in_clmm_position {
        println!("Position:       ticks [{}, {}]", s.tick_lower, s.tick_upper);
    } else {
        println!("Position:       none, deposits and withdrawals are open");
    }
    Ok(())
}

/// Week 8: create the user's card PDA
pub fn open_card(rpc_url: &str, program_id: &Pubkey, keypair: &str, vault: &Pubkey) -> Result<()> {
    let payer = load_keypair(keypair)?;
    let ix = Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(user_card(program_id, vault, &payer.pubkey()), false),
            AccountMeta::new_readonly(*vault, false),
            AccountMeta::new(payer.pubkey(), true),
            AccountMeta::new_readonly(system_program::ID, false),
        ],
        data: get_anchor_discriminator("open_position").to_vec(),
    };
    send_and_confirm_tx(rpc_url, &payer, &[ix], "Open Card")?;
    Ok(())
}

/// Week 9: deposit Token A and receive share-tokens
pub fn deposit(rpc_url: &str, program_id: &Pubkey, keypair: &str, vault: &Pubkey, amount: u64) -> Result<()> {
    let payer = load_keypair(keypair)?;
    let user = payer.pubkey();
    let s = fetch_vault(rpc_url, vault)?;
    let ix = Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*vault, false),
            AccountMeta::new_readonly(authority(program_id, vault), false),
            AccountMeta::new(user_card(program_id, vault, &user), false),
            AccountMeta::new(get_associated_token_address(&user, &s.token_a_mint), false),
            AccountMeta::new(s.vault_token_a, false),
            AccountMeta::new(s.share_mint, false),
            AccountMeta::new(get_associated_token_address(&user, &s.share_mint), false),
            AccountMeta::new_readonly(user, true),
            AccountMeta::new_readonly(spl_token::ID, false),
        ],
        data: data("deposit", amount),
    };
    let ata = create_associated_token_account_idempotent(&user, &user, &s.share_mint, &spl_token::ID);
    send_and_confirm_tx(rpc_url, &payer, &[ata, ix], "Deposit")?;
    Ok(())
}

/// Week 10: burn share-tokens and receive a proportional part of both reserves
pub fn withdraw(rpc_url: &str, program_id: &Pubkey, keypair: &str, vault: &Pubkey, shares: u64) -> Result<()> {
    let payer = load_keypair(keypair)?;
    let user = payer.pubkey();
    let s = fetch_vault(rpc_url, vault)?;
    let ata = |mint: &Pubkey| create_associated_token_account_idempotent(&user, &user, mint, &spl_token::ID);
    let ix = Instruction {
        program_id: *program_id,
        accounts: vec![
            AccountMeta::new(*vault, false),
            AccountMeta::new_readonly(authority(program_id, vault), false),
            AccountMeta::new(user_card(program_id, vault, &user), false),
            AccountMeta::new(get_associated_token_address(&user, &s.token_a_mint), false),
            AccountMeta::new(get_associated_token_address(&user, &s.token_b_mint), false),
            AccountMeta::new(s.vault_token_a, false),
            AccountMeta::new(s.vault_token_b, false),
            AccountMeta::new(s.share_mint, false),
            AccountMeta::new(get_associated_token_address(&user, &s.share_mint), false),
            AccountMeta::new_readonly(user, true),
            AccountMeta::new_readonly(spl_token::ID, false),
        ],
        data: data("withdraw", shares),
    };
    send_and_confirm_tx(rpc_url, &payer, &[ata(&s.token_a_mint), ata(&s.token_b_mint), ix], "Withdraw")?;
    Ok(())
}
