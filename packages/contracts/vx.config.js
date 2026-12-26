module.exports = {
  endpoints: [
    {
      host: process.env.VX_RPC_HOST || '127.0.0.1',
      port: Number(process.env.VX_RPC_PORT || 8545),
      protocol: process.env.VX_RPC_PROTOCOL || 'http',
      type: 'rpc',
    },
    {
      type: 'ipfs',
      gateway: process.env.VX_IPFS_GATEWAY || 'https://ipfs.io',
    },
  ],
  compiler: {
    entries: ['contracts'],
    outDir: 'artifacts/vxc',
    cache: true,
    emitTypes: true,
  },
  networks: {
    localhost: {
      url: 'http://127.0.0.1:8545',
      chainId: 31337,
    },
  },
  deploy: {
    outDir: 'deployments',
    confirmations: 1,
  },
};
