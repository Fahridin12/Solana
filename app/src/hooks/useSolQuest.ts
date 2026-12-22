import { useCallback, useEffect, useMemo, useState } from "react";
import { useAnchorWallet, useConnection } from "@solana/wallet-adapter-react";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";
import { AnchorProvider, Program } from "@anchor-lang/core";
import BN from "bn.js";
import {
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  getAccount,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";

import idl from "../idl/solquest.json";
import appConfig from "../config.json";
import { errorText, sendTx } from "../lib/tx";

const programId = new PublicKey(idl.address);
const rewardMint = new PublicKey(appConfig.rewardMint);

export interface ProfileData {
  authority: string;
  username: string;
  bio: string;
  counter: number;
  xp: number;
  level: number;
  tokensClaimed: number;
  bump: number;
}

export function useSolQuest() {
  const { connection } = useConnection();
  const wallet = useAnchorWallet();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [pdaAddress, setPdaAddress] = useState<string | null>(null);
  const [pdaBump, setPdaBump] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<number>(0);
  const [claimableRewards, setClaimableRewards] = useState<number>(0);

  // Derive PDAs
  const getProfilePda = useCallback(
    (authority: PublicKey) => {
      return PublicKey.findProgramAddressSync(
        [Buffer.from("user-profile"), authority.toBuffer()],
        programId
      );
    },
    []
  );

  const getConfigPda = useCallback(() => {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("solquest-config")],
      programId
    );
  }, []);

  const getMintAuthorityPda = useCallback(() => {
    return PublicKey.findProgramAddressSync(
      [Buffer.from("mint-authority")],
      programId
    );
  }, []);

  const program = useMemo(() => {
    if (!wallet) return null;
    const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
    return new Program<any>(idl as any, provider);
  }, [connection, wallet]);

  /** Send, refresh and return the signature. Errors go to the banner. */
  const run = async (build: (p: Program<any>, user: PublicKey) => Promise<TransactionInstruction[]>) => {
    if (!program || !wallet) throw new Error("Кошелёк не подключён");
    setError(null);
    try {
      const tx = await sendTx(program.provider as AnchorProvider, await build(program, wallet.publicKey));
      await fetchData();
      return tx;
    } catch (e) {
      console.error(e);
      setError(errorText(e));
      throw e;
    }
  };

  // Fetch all user on-chain data
  const fetchData = useCallback(async () => {
    if (!wallet) {
      setProfile(null);
      setPdaAddress(null);
      setPdaBump(null);
      setTokenBalance(0);
      setClaimableRewards(0);
      return;
    }

    try {
      setLoading(true);

      // 2. Fetch User Profile PDA
      const [profilePda, bump] = getProfilePda(wallet.publicKey);
      setPdaAddress(profilePda.toBase58());
      setPdaBump(bump);

      if (program) {
        try {
          const profileAcc: any = await (program.account as any).userProfile.fetch(profilePda);
          if (profileAcc) {
            const counter = profileAcc.counter ? profileAcc.counter.toNumber() : 0;
            const xp = profileAcc.xp ? profileAcc.xp.toNumber() : 0;
            const level = profileAcc.level || 1;
            const claimed = profileAcc.tokensClaimed ? profileAcc.tokensClaimed.toNumber() : 0;

            setProfile({
              authority: profileAcc.authority.toBase58(),
              username: profileAcc.username,
              bio: profileAcc.bio,
              counter,
              xp,
              level,
              tokensClaimed: claimed,
              bump: profileAcc.bump,
            });

            // Calculate claimable tokens: (counter * 10) - claimed
            const totalEarned = counter * 10;
            const claimedTokens = claimed / 1e6;
            setClaimableRewards(Math.max(0, totalEarned - claimedTokens));
          }
        } catch {
          // Profile account does not exist yet
          setProfile(null);
          setClaimableRewards(0);
        }
      }

      // 3. Fetch SPL Token Account Balance
      const userAta = getAssociatedTokenAddressSync(rewardMint, wallet.publicKey);
      try {
        const tokenAcc = await getAccount(connection, userAta);
        setTokenBalance(Number(tokenAcc.amount) / 1e6);
      } catch {
        setTokenBalance(0);
      }
    } catch (e) {
      console.error("Error fetching SolQuest data:", e);
    } finally {
      setLoading(false);
    }
  }, [wallet, connection, getProfilePda, program]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const ata = (owner: PublicKey) => getAssociatedTokenAddressSync(rewardMint, owner);
  const ensureAta = (payer: PublicKey, owner: PublicKey) =>
    createAssociatedTokenAccountIdempotentInstruction(payer, ata(owner), owner, rewardMint);

  // Initialize Profile (Week 6)
  const createProfile = (username: string, bio: string) =>
    run(async (p, user) => [
      await p.methods
        .initProfile(username, bio)
        .accountsPartial({
          profile: getProfilePda(user)[0],
          config: getConfigPda()[0],
          authority: user,
          systemProgram: SystemProgram.programId,
        })
        .instruction(),
    ]);

  // Increment Counter (Week 5)
  const incrementCounter = () =>
    run(async (p, user) => [
      await p.methods
        .incrementCounter()
        .accountsPartial({ profile: getProfilePda(user)[0], config: getConfigPda()[0], authority: user })
        .instruction(),
    ]);

  // Claim SPL Rewards via CPI Mint (Week 7)
  const claimRewards = (amountTokens: number) =>
    run(async (p, user) => [
      ensureAta(user, user),
      await p.methods
        .claimReward(new BN(Math.round(amountTokens * 1e6)))
        .accountsPartial({
          profile: getProfilePda(user)[0],
          config: getConfigPda()[0],
          rewardMint,
          mintAuthority: getMintAuthorityPda()[0],
          userTokenAccount: ata(user),
          authority: user,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .instruction(),
    ]);

  // Transfer SPL Tokens (Week 7)
  const transferRewards = (recipientAddress: string, amountTokens: number) =>
    run(async (p, user) => {
      const recipient = new PublicKey(recipientAddress);
      return [
        ensureAta(user, recipient),
        await p.methods
          .transferReward(new BN(Math.round(amountTokens * 1e6)))
          .accountsPartial({ from: ata(user), to: ata(recipient), authority: user, tokenProgram: TOKEN_PROGRAM_ID })
          .instruction(),
      ];
    });

  return {
    loading,
    error,
    clearError: () => setError(null),
    profile,
    pdaAddress,
    pdaBump,
    tokenBalance,
    claimableRewards,
    createProfile,
    incrementCounter,
    claimRewards,
    transferRewards,
    refetch: fetchData,
    programId: programId.toBase58(),
    rewardMint: rewardMint.toBase58(),
  };
}
