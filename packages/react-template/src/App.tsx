import React from 'react';
import { ConnectWallet, SendPayment, GasTracker } from 'vx3/react';

export default function App() {
  return (
    <div style={{ maxWidth: '600px', margin: '2rem auto', padding: '0 1rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      <h1 style={{ fontSize: '1.5rem', margin: 0 }}>VX3 Demo</h1>
      <ConnectWallet />
      <GasTracker rpcUrl="http://localhost:8545" />
      <SendPayment
        to="0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
        amount="0.01"
        currency="ETH"
        mode="rpc"
        rpcUrl="http://localhost:8545"
        onSuccess={(result) => {
          console.log('Payment successful:', result.txHash);
          alert('Payment successful: ' + result.txHash);
        }}
        onError={(err) => {
          console.error('Payment failed:', err);
          alert('Payment failed: ' + err.message);
        }}
      />
    </div>
  );
}
