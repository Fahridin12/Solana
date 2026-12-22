#!/usr/bin/env bash
# Build the programs and deploy them to devnet. Needs about 2.5 devnet SOL.
# KEYPAIR      wallet that pays and becomes the upgrade authority
# PROGRAMS     which programs to deploy (default: all)
# PROGRAM_KEYS folder with <program>.json for each program (program address keys)
# Chunks go straight to the validators (no --use-rpc): the public RPC limits the request rate.
# The buffer key is kept in PROGRAM_KEYS, so a retry continues where the last one stopped.
set -euo pipefail
cd "$(dirname "$0")/.."
KEYPAIR="${KEYPAIR:-$HOME/.config/solana/id.json}"
PROGRAM_KEYS="${PROGRAM_KEYS:-$HOME/keys}"
SO_DIR="${SO_DIR:-target/deploy}"
# Devnet accepts only v3 bytecode since SIMD-0500. Needs Solana CLI 4.3 or newer.
[ "${SKIP_BUILD:-}" ] || cargo build-sbf --arch v3
for program in ${PROGRAMS:-solquest liquidity_vault safe_deal}; do
  buffer="$PROGRAM_KEYS/$program-buffer.json"
  [ -f "$buffer" ] || solana-keygen new --no-bip39-passphrase --silent --outfile "$buffer"
  for attempt in 1 2 3 4 5 6 7 8; do
    echo "== $program, attempt $attempt"
    if timeout 150 solana -u devnet program deploy "$SO_DIR/$program.so" --program-id "$PROGRAM_KEYS/$program.json" \
      --keypair "$KEYPAIR" --buffer "$buffer" --with-compute-unit-price 10000 --max-sign-attempts 10; then
      rm "$buffer"
      break
    fi
    [ "$attempt" != 8 ] || exit 1
    sleep 5
  done
done
solana -u devnet balance --keypair "$KEYPAIR"
