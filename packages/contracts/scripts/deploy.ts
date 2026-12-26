import vx from 'vx3';

const main = async () => {
  const rpcUrl = process.env.VX_RPC_URL || vx.getRpcUrl();
  const privateKey = process.env.PRIVATE_KEY;

  if (!privateKey) {
    throw new Error('Set PRIVATE_KEY in your environment before deploying.');
  }

  const deployed = await vx.deployContract({
    artifact: 'FileTimestamp',
    rpcUrl,
    privateKey,
    save: true,
  });

  console.log('FileTimestamp deployed to:', deployed.address);
  console.log('  txHash:', deployed.txHash);
  if (deployed.deploymentPath) {
    console.log('  saved:', deployed.deploymentPath);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
