// Privacy mode state (#129). One module-level flag that money() reads, so every
// amount in the app hides at once; App.tsx re-renders the tree when it flips.
// Saved in SecureStore so the choice survives a restart.

import * as SecureStore from 'expo-secure-store';

const KEY = 'finvault.hideAmounts';
let hidden = false;

export const amountsHidden = () => hidden;

export async function loadAmountsHidden(): Promise<boolean> {
  try { hidden = (await SecureStore.getItemAsync(KEY)) === '1'; } catch { hidden = false; }
  return hidden;
}

export function setAmountsHidden(value: boolean): void {
  hidden = value;
  SecureStore.setItemAsync(KEY, value ? '1' : '0').catch(() => {});
}
