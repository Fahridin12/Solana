#!/usr/bin/env bash
# Start a local validator with both programs and the real Raydium CLMM copied from devnet.
# Usage: scripts/test-local.sh [command]   (default: npm test)
set -euo pipefail
cd "$(dirname "$0")/.."
export KEYPAIR="${KEYPAIR:-$HOME/.config/solana/id.json}"
export RPC_URL=http://127.0.0.1:8899
SO_DIR="${SO_DIR:-target/deploy}"
LEDGER="$(mktemp -d)"
trap 'kill $VALIDATOR 2>/dev/null || true; rm -rf "$LEDGER"' EXIT

solana-test-validator --quiet --reset --ledger "$LEDGER" --url https://api.devnet.solana.com \
  --mint "$(solana-keygen pubkey "$KEYPAIR")" \
  --clone-upgradeable-program DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH \
  --clone CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu \
  --upgradeable-program HXHxt3fvUxSSwFiL9V13fjv6wsVgHJnS9zyq4tJumSha "$SO_DIR/liquidity_vault.so" none \
  --upgradeable-program 9KTUfdFjZNnaXnQ6et2foytC3xtE2fD5E12dKuDhTVyC "$SO_DIR/solquest.so" none \
  --upgradeable-program UhqE1bnZBUTwxo3UaF6dRgBLqRbjK5ot7XRNyF11Ws1 "$SO_DIR/safe_deal.so" none &
VALIDATOR=$!
for _ in $(seq 60); do
  solana -u "$RPC_URL" slot 2>/dev/null | grep -qE '^[1-9]' && break
  sleep 0.5
done
${@:-npm test}
