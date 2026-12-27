'use strict';

const {
  vxSchemas,
  validateInput,
  sendPaymentInputSchema,
  getBalanceWeiInputSchema,
  mintNftInputSchema,
  deployContractInputSchema,
  vxErrorSchema,
} = require('../dist/schemas/index');
const { VxError } = require('../dist/core/errors');

describe('vx3/schemas JSON Schema definitions', () => {
  it('exposes JSON-serializable draft 2020-12 schemas for all core operations', () => {
    const serialized = JSON.stringify(vxSchemas);
    const parsed = JSON.parse(serialized);
    expect(parsed.vxError.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(parsed.getBlockNumber.input.type).toBe('object');
    expect(parsed.getBalanceWei.output.required).toContain('balanceWei');
    expect(parsed.getGasFees.output.required).toEqual(['unit', 'raw']);
    expect(parsed.sendPayment.input.required).toEqual(['to', 'amountEth']);
    expect(parsed.mintNFT.input.required).toEqual(['contractAddress']);
    expect(parsed.deployContract.input.required).toEqual(['artifact']);
  });

  it('validates valid inputs without throwing', () => {
    expect(() =>
      validateInput(sendPaymentInputSchema, {
        to: '0x' + '1'.repeat(40),
        amountEth: '0.25',
        dryRun: true,
      })
    ).not.toThrow();

    expect(() =>
      validateInput(getBalanceWeiInputSchema, {
        address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      })
    ).not.toThrow();

    expect(() =>
      validateInput(mintNftInputSchema, {
        contractAddress: '0x' + 'a'.repeat(40),
        tokenId: '123',
      })
    ).not.toThrow();

    expect(() =>
      validateInput(deployContractInputSchema, {
        artifact: 'MyToken',
        args: [1, 'hello'],
        save: false,
      })
    ).not.toThrow();

    expect(() =>
      validateInput(vxErrorSchema, {
        code: 'VX_POLICY_DENIED',
        message: 'blocked',
        retryable: false,
      })
    ).not.toThrow();
  });

  it('rejects missing required fields, bad patterns, wrong types, and unknown fields', () => {
    // missing required
    expect(() => validateInput(sendPaymentInputSchema, { to: '0x' + '1'.repeat(40) })).toThrow(VxError);
    // invalid address pattern
    expect(() =>
      validateInput(sendPaymentInputSchema, { to: 'not-an-address', amountEth: '0.1' })
    ).toThrow(/pattern/);
    // negative / non-decimal amountEth
    expect(() =>
      validateInput(sendPaymentInputSchema, { to: '0x' + '1'.repeat(40), amountEth: '-1' })
    ).toThrow(/pattern/);
    // unknown field (additionalProperties: false)
    expect(() =>
      validateInput(sendPaymentInputSchema, {
        to: '0x' + '1'.repeat(40),
        amountEth: '0.1',
        privateKey: '0x' + 'a'.repeat(64),
      })
    ).toThrow(/Unknown field/);
    // invalid enum
    expect(() =>
      validateInput(vxErrorSchema, { code: 'UNKNOWN', message: 'x', retryable: false })
    ).toThrow(/Invalid value/);
    // below minimum
    expect(() =>
      validateInput(sendPaymentInputSchema, {
        to: '0x' + '1'.repeat(40),
        amountEth: '0.1',
        gasLimit: 0,
      })
    ).toThrow(/>= 1/);
  });
});
