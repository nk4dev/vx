import { getRpcUrl } from '../core/contract';
import { mintNFT } from '../nft/index';

function parseArgs(args: string[]) {
  const out: {
    contractAddress?: string;
    to?: string;
    tokenId?: string;
    tokenURI?: string;
    functionName?: string;
    rpc?: string;
    key?: string;
    json: boolean;
    error?: string;
  } = { json: args.includes('--json') };

  if (args.length >= 1 && !args[0].startsWith('-')) {
    out.contractAddress = args[0];
  }

  for (let i = 1; i < args.length; i++) {
    const a = args[i];
    const next = args[i + 1];
    const valueFlags = ['--to', '--id', '--uri', '--fn', '--rpc', '-r', '--key', '-k'];
    if (!valueFlags.includes(a)) continue;
    // Never fall back silently: a forgotten value must not mint through
    // whatever RPC / key / recipient happens to be the default.
    if (!next || next.startsWith('-')) {
      out.error = `Missing value for ${a}`;
      break;
    }
    if (a === '--to') out.to = next;
    else if (a === '--id') out.tokenId = next;
    else if (a === '--uri') out.tokenURI = next;
    else if (a === '--fn') out.functionName = next;
    else if (a === '--rpc' || a === '-r') out.rpc = next;
    else out.key = next;
    i++;
  }
  return out;
}

export async function handleNftCommand(argv: string[]) {
  const sub = argv[0];
  const parsed = parseArgs(argv.slice(1));
  const { json } = parsed;

  const fail = (message: string): void => {
    if (json) console.log(JSON.stringify({ error: message }));
    else console.error(message);
    process.exitCode = 1;
  };

  if (parsed.error) {
    fail(parsed.error);
    return;
  }
  if (sub !== 'mint') {
    fail('Usage: vx3 nft mint <contractAddress> [options]');
    return;
  }

  if (!parsed.contractAddress) {
    fail(
      'Usage: vx3 nft mint <contractAddress> [--to <address>] [--id <tokenId>] [--uri <tokenURI>] [--fn <functionName>] [--rpc <url>] [--key <privateKey>] [--json]'
    );
    return;
  }

  let rpcUrl = parsed.rpc;
  if (!rpcUrl) {
    try {
      rpcUrl = getRpcUrl();
    } catch (err) {
      fail(`${(err as Error).message} Or pass --rpc <url>.`);
      return;
    }
  }

  if (parsed.key && !json) {
    console.error(
      'Warning: --key exposes your private key in shell history and process listings. Prefer the PRIVATE_KEY environment variable.'
    );
  }
  const privateKey = parsed.key ?? process.env.PRIVATE_KEY;
  if (!privateKey) {
    fail(
      'Private key not provided. Set PRIVATE_KEY env var or use --key <privateKey>.'
    );
    return;
  }

  if (!json) {
    console.log(
      `Minting NFT on contract ${parsed.contractAddress} via ${rpcUrl}`
    );
  }

  try {
    const res = await mintNFT({
      rpcUrl: rpcUrl as string,
      privateKey: privateKey as string,
      contractAddress: parsed.contractAddress as string,
      to: parsed.to,
      tokenId:
        parsed.tokenId !== undefined ? BigInt(parsed.tokenId) : undefined,
      tokenURI: parsed.tokenURI,
      functionName: parsed.functionName,
    });

    if (json) {
      console.log(
        JSON.stringify({
          txHash: res.txHash,
          blockNumber: res.receipt?.blockNumber ?? null,
        })
      );
    } else {
      console.log('NFT minted. Transaction hash:', res.txHash);
      if (res.receipt) {
        console.log('Confirmed in block', res.receipt.blockNumber);
      }
    }
    process.exitCode = 0;
  } catch (err) {
    fail(`Mint failed: ${(err as Error).message}`);
  }
}
