// Öffentliche Nostr-Relays: speichern die (verschlüsselten) Daten, ohne Konto.
// Jedes Ereignis geht an alle – fällt eines aus, tragen die anderen weiter.
const DEFAULT = [
  'wss://nos.lol',
  'wss://relay.damus.io',
  'wss://relay.primal.net',
  'wss://nostr.mom',
  'wss://offchain.pub',
];
let custom = null;
try { custom = JSON.parse(localStorage.getItem('bp:relays')); } catch {}
export const RELAYS = Array.isArray(custom) && custom.length ? custom : DEFAULT;
export const KIND = 30078; // NIP-78: beliebige App-Daten, je Schlüssel + "d" ersetzbar
