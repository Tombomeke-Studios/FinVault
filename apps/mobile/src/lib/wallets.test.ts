import { describe, expect, it } from 'vitest';
import { walletLabel } from './wallets';

describe('walletLabel', () => {
  it('names each wallet type like the server does', () => {
    expect(walletLabel({ type: 'checking' })).toBe('Everyday Checking');
    expect(walletLabel({ type: 'savings' })).toBe('Savings Vault');
    expect(walletLabel({ type: 'travel' })).toBe('Travel Multi-Currency');
    expect(walletLabel({ type: 'pocket', currency: 'USD' })).toBe('USD Pocket');
  });

  it('prefers a real name and never returns a blank', () => {
    expect(walletLabel({ name: 'Holiday', type: 'travel' })).toBe('Holiday');
    expect(walletLabel({ name: '  ', type: 'savings' })).toBe('Savings Vault');
    expect(walletLabel(undefined)).toBe('Everyday Checking');
  });
});
