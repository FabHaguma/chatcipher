/**
 * Chat Cipher — the passphrase
 *
 * Rings are puzzles. This is the part that really protects a message: AES-256
 * in GCM mode, with the key stretched from the passphrase by PBKDF2. All of it
 * is the browser's own Web Crypto; nothing here is home-made.
 *
 * A sealed message is:  2 seal bytes · 16 salt · 12 nonce · encrypted text + tag
 */
(function (root) {
  "use strict";

  const { SEAL, toBytes, isSealed } = root.ChatCipher;

  const SALT_SIZE = 16;
  const NONCE_SIZE = 12;
  const TAG_SIZE = 16;
  const HEADER_SIZE = SEAL.length + SALT_SIZE + NONCE_SIZE;

  // Slow on purpose: every guess at a passphrase costs this many rounds.
  // Changing the number makes messages already sent impossible to open.
  const ROUNDS = 600000;

  const random = (size) => crypto.getRandomValues(new Uint8Array(size));

  /**
   * The same passphrase typed on another keyboard, or heard over the phone, must
   * give the same key: accents are unified, and a dash counts as a space.
   */
  const tidy = (passphrase) => passphrase.normalize("NFKC").replace(/[\s\-–—]+/g, " ").trim();

  /* ── Keys ────────────────────────────────────────────────────── */

  const derived = new Map(); // the last few keys, so typing does not wait for PBKDF2 each time

  function keyFor(passphrase, salt) {
    const id = `${salt.join()} ${tidy(passphrase)}`;
    if (!derived.has(id)) {
      if (derived.size >= 4) derived.delete(derived.keys().next().value);
      derived.set(
        id,
        crypto.subtle
          .importKey("raw", toBytes(tidy(passphrase)), "PBKDF2", false, ["deriveKey"])
          .then((words) =>
            crypto.subtle.deriveKey(
              { name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS },
              words,
              { name: "AES-GCM", length: 256 },
              false,
              ["encrypt", "decrypt"]
            )
          )
      );
    }
    return derived.get(id);
  }

  /* ── Seal and unseal ─────────────────────────────────────────── */

  let current = { passphrase: null, salt: null };

  async function seal(bytes, passphrase) {
    // One salt per passphrase per visit, but a new nonce for every single message.
    if (current.passphrase !== passphrase) current = { passphrase, salt: random(SALT_SIZE) };
    const { salt } = current;
    const nonce = random(NONCE_SIZE);
    const key = await keyFor(passphrase, salt);
    const settings = { name: "AES-GCM", iv: nonce, additionalData: Uint8Array.from(SEAL) };
    const encrypted = new Uint8Array(await crypto.subtle.encrypt(settings, key, bytes));
    return Uint8Array.from([...SEAL, ...salt, ...nonce, ...encrypted]);
  }

  async function unseal(sealed, passphrase) {
    if (!isSealed(sealed) || sealed.length < HEADER_SIZE + TAG_SIZE) {
      throw new Error("This locked message is incomplete. Copy the whole message again.");
    }
    const salt = sealed.slice(SEAL.length, SEAL.length + SALT_SIZE);
    const nonce = sealed.slice(SEAL.length + SALT_SIZE, HEADER_SIZE);
    const key = await keyFor(passphrase, salt);
    const settings = { name: "AES-GCM", iv: nonce, additionalData: Uint8Array.from(SEAL) };
    try {
      return new Uint8Array(await crypto.subtle.decrypt(settings, key, sealed.slice(HEADER_SIZE)));
    } catch {
      throw new Error("That passphrase does not open this message.");
    }
  }

  /* ── Making one up ───────────────────────────────────────────── */

  /**
   * Four made-up words such as "tavoki-mesupa-ridono-zebuka": easy to say over
   * the phone, and about 75 bits of chance, far beyond guessing.
   */
  function inventPassphrase() {
    const consonants = "bdfghjkmnprstvz";
    const vowels = "aeiou";
    const syllables = [];
    while (syllables.length < 12) {
      const [n] = random(1);
      if (n >= 225) continue; // 225 = 3 × 75, so all 75 syllables stay equally likely
      syllables.push(consonants[n % 15] + vowels[Math.floor(n / 15) % 5]);
    }
    return [0, 3, 6, 9].map((i) => syllables.slice(i, i + 3).join("")).join("-");
  }

  /** Browsers only offer Web Crypto on https pages, localhost and local files. */
  const canSeal = () => Boolean(globalThis.crypto && crypto.subtle);

  Object.assign(root.ChatCipher, { seal, unseal, inventPassphrase, canSeal });
})(globalThis);
