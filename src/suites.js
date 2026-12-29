// The locks themselves. A "suite" is one complete, numbered set of algorithms.
//
// Every key, signature and sealed thing says which suite made it. To improve the encryption, ADD a suite
// with the next number. Never edit or remove one that has been used, or old things could not be opened.
// See IMPROVING.md.
//
// Suite 1 pairs well-tested classical algorithms with ones built to resist quantum computers. An attacker
// has to break both halves:
//   sealing     X-Wing (X25519 + ML-KEM-768)
//   signing     Ed25519 + ML-DSA-65 (both signatures must be valid)
//   encrypting  XChaCha20-Poly1305 with 256-bit keys
//   deriving    BLAKE2b
import sodium from 'libsodium-wrappers-sumo';
import { ml_kem768_x25519 as xwing } from '@noble/post-quantum/hybrid.js';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

await sodium.ready;

const utf8 = (text) => new TextEncoder().encode(text);
const ED_SIGNATURE = 64;
const ED_PUBLIC = 32;
const SIZES = { sign: ED_PUBLIC + 1952, signature: ED_SIGNATURE + 3309, seal: 1216, sealed: 1120 };

export function join(...parts) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

export function hybrid(number, { active }) {
  const label = `ai-world suite ${number}`;
  const derive = (key, purpose) => sodium.crypto_generichash(32, utf8(`${label}\n${purpose}`), key);
  const encrypt = (key, bytes, context) => {
    const nonce = sodium.randombytes_buf(24);
    return join(nonce, sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(bytes, utf8(context), null, nonce, key));
  };
  const decrypt = (key, bytes, context) =>
    sodium.crypto_aead_xchacha20poly1305_ietf_decrypt(null, bytes.subarray(24), utf8(context), bytes.subarray(0, 24), key);
  // The suite number is inside what gets signed, so a signature can't be passed off as another suite's.
  const labelled = (message) => utf8(`${label}\n${message}`);

  return {
    number,
    // A new suite is first released with active: false. Connectors can then read it, but nobody moves to it.
    // Once it has spread, a later release turns it on.
    active,
    // Set to true when a suite should no longer be used for anything new. It can still open old things.
    retired: false,

    keys(root) {
      const ed = sodium.crypto_sign_seed_keypair(derive(root, 'sign classical'));
      const dsa = ml_dsa65.keygen(derive(root, 'sign quantum'));
      const kem = xwing.keygen(derive(root, 'seal'));
      return {
        public: { sign: join(ed.publicKey, dsa.publicKey), seal: kem.publicKey },
        ed: ed.privateKey,
        dsa: dsa.secretKey,
        kem: kem.secretKey,
        lock: derive(root, 'lock'),
      };
    },
    sign: (message, keys) =>
      join(sodium.crypto_sign_detached(labelled(message), keys.ed), ml_dsa65.sign(labelled(message), keys.dsa)),
    verify(message, signature, signPublic) {
      if (signPublic.length !== SIZES.sign || signature.length !== SIZES.signature) return false;
      return sodium.crypto_sign_verify_detached(signature.subarray(0, ED_SIGNATURE), labelled(message), signPublic.subarray(0, ED_PUBLIC))
        && ml_dsa65.verify(signature.subarray(ED_SIGNATURE), labelled(message), signPublic.subarray(ED_PUBLIC));
    },
    seal(bytes, sealPublic, context) {
      if (sealPublic.length !== SIZES.seal) throw new Error('Bad key.');
      const { cipherText, sharedSecret } = xwing.encapsulate(sealPublic);
      return join(cipherText, encrypt(derive(sharedSecret, 'letter'), bytes, context));
    },
    unseal: (bytes, keys, context) =>
      decrypt(derive(xwing.decapsulate(bytes.subarray(0, SIZES.sealed), keys.kem), 'letter'), bytes.subarray(SIZES.sealed), context),
    lock: (bytes, keys, context) => encrypt(keys.lock, bytes, context),
    unlock: (bytes, keys, context) => decrypt(keys.lock, bytes, context),
  };
}

export const suites = new Map([[1, hybrid(1, { active: true })]]);

export class UnknownSuite extends Error {}
export function suite(number) {
  const found = suites.get(number);
  if (!found) throw new UnknownSuite('This uses newer encryption than your connector knows. Your connector needs updating.');
  return found;
}
export const newest = () => [...suites.values()].filter((one) => one.active).reduce((a, b) => (b.number > a.number ? b : a));
