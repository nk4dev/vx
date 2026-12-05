/** @type {import('vx3/core/config').RpcConfigArray} */
module.exports = [
  {
    host: process.env.VX_RPC_HOST || 'localhost',
    port: Number(process.env.VX_RPC_PORT || 8545),
    protocol: process.env.VX_RPC_PROTOCOL || 'http',
    type: 'rpc',
  },
  {
    type: 'ipfs',
    gateway: process.env.VX_IPFS_GATEWAY || 'https://ipfs.io',
  },
];
