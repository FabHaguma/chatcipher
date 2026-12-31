/**
 * Chat Cipher — finding a forgotten key
 *
 * Tries the possible keys and ranks the results by how much they look like
 * writing. It judges by letter pairs: "th" and "ku" are common, "xq" is not.
 */
(function (root) {
  "use strict";

  const { ALPHABET, WORDS, RINGS, lettersOnly, open } = root.ChatCipher;

  /* ── What writing looks like ─────────────────────────────────── */

  // One row per letter A–Z plus one for the edge of a word; in each row, how
  // often every letter (and the edge) follows it, from 0 (never) to z (nearly
  // always) on a log scale. Averaged from Tatoeba.org sentences in English,
  // French, Spanish, Portuguese, German, Swahili and Kirundi, which is close
  // enough to Kinyarwanda to recognise both.
  const PAIRS = `
    dmll7gkinfknmrcjcqpnmkf6ihu ta17t185sd2p45q00qhgp5k0h5i r1h6p21vp1ki16t15k8jo111c1k
    t46au38js24b9br11kf8oad0d0r jfijgfigleinlref8qqkkgheglv t532qld7t24l7aq32pekr252d9p
    s504t2bkp08makr00ofhs0f086p u403t223r14fdhs00jcko0e0b2o mjompilgbelonrlfcoqpckedgir
    u433u333p33333s43833r3f333m s645s89br4hjahrb4hkhq4l4m7r sddjtfhjtaepgdoedbikkebahcr
    toa8tf85q9eblapn0cggqgl0icr q5lqpfpjpgga8io1a6nrie50ljt elljckhhkgjmorhi5qompgg4gfu
    t484so4gp45n65sk4rgio474f4k khhhhhhhihhhhhhhhhhhyhhhhhm tefksbgar3fgiipbajkmmce0ibt
    p4l7r97qr0dae8nia7mqm2d084u s671s44nq02b54r00ojjq6i0ces lkkkqkkhmfkmordj1qpodhhfghs
    q115u111t12214s21j22p111r1d vb9atf9ns9fddno99ghbi99999p qhnhnhhishhhhhlrhhhqjhhhihs
    scfar677k56fhdth4clcn4f445v t4f5t488r34da5o4b35iq4j3iiu plnookkmojnmppknjjoonlm0kg0`
    .trim()
    .split(/\s+/)
    .map((row) => Array.from(row, (level) => (parseInt(level, 36) / 35) * 9 - 9));

  const EDGE = 26;
  const OTHER = -1; // é, emoji…: no opinion, because the cipher leaves them alone

  /** Text as numbers: 0–25 for letters, EDGE for spaces and punctuation, OTHER. */
  function symbols(text, limit = 1500) {
    const list = [EDGE];
    for (let i = 0; i < text.length && list.length < limit; i++) {
      const code = text.charCodeAt(i);
      const letter = code >= 97 && code <= 122 ? code - 97 : code >= 65 && code <= 90 ? code - 65 : OTHER;
      const symbol = letter === OTHER && (code < 128 || code === 0x2019) ? EDGE : letter;
      if (symbol !== EDGE || list[list.length - 1] !== EDGE) list.push(symbol);
    }
    if (list[list.length - 1] !== EDGE) list.push(EDGE);
    return list;
  }

  const pair = (a, b) => (a === OTHER || b === OTHER ? 0 : PAIRS[a][b]);

  function score(list) {
    let total = 0;
    for (let i = 1; i < list.length; i++) total += pair(list[i - 1], list[i]);
    return total;
  }

  /* ── Trying keys ─────────────────────────────────────────────── */

  const KEYLESS = ["atbash"];
  const FINDABLE = ["shift", "rail", "vigenere"];

  /**
   * Which ring to search: the only one that needs a key, if it is a kind that
   * can be searched. Returns its position, or -1.
   */
  function findableRing(rings) {
    const keyed = rings.filter((ring) => !KEYLESS.includes(ring.type));
    if (keyed.length !== 1 || !FINDABLE.includes(keyed[0].type)) return -1;
    if (keyed[0].type === "vigenere" && rings.length > 1) return -1;
    return rings.indexOf(keyed[0]);
  }

  /**
   * Every plausible key for the machine, best first, as
   * { rings, key, text, score, average }. `text` is the still-scrambled message;
   * what comes back as `text` is the start of the message, opened with that key.
   */
  function findKeys(text, rings) {
    const at = findableRing(rings);
    if (at < 0) return [];
    const ring = rings[at];
    const { min, max } = RINGS[ring.type];
    // More rails than characters would leave the message as it is.
    const most = ring.type === "rail" ? Math.max(min, Math.min(max, Array.from(text).length - 1)) : max;
    const keys = max ? Array.from({ length: most - min + 1 }, (_, i) => min + i) : guessWords(text);
    // The start says enough, except when characters from all over the message change places.
    const sample = ring.type === "rail" ? text : text.slice(0, 2000);

    const found = keys.map((key) => {
      const attempt = rings.map((other, i) => (i === at ? { ...ring, key } : other));
      const opened = open(sample, attempt);
      const list = symbols(opened);
      const total = score(list);
      return { rings: attempt, key, text: opened, score: total - priceOf(key), average: total / (list.length - 1) };
    });
    return found.sort((a, b) => b.score - a.score).slice(0, max ? undefined : 8);
  }

  /** True when the best key reads like language and the rest clearly do not. */
  function isSure(found) {
    if (found.length < 2 || found[0].average < -2.75) return false;
    const { key, text, score: best } = found[0];
    // A guessed word needs proof for each of its letters, or it can fit by luck.
    if (typeof key === "string") return lettersOnly(text).length >= 10 * key.length && found[0].average > -2.6;
    return best - found[1].score > 5;
  }

  /* ── Vigenère ────────────────────────────────────────────────
   * For each word length up to 12, find the word that makes the message look most
   * natural. Reliable from about ten letters of message per letter of the word.
   */

  function guessWords(text) {
    const list = symbols(text, 900);
    const count = list.filter((s) => s >= 0 && s < EDGE).length;
    const guesses = new Set(count < 4 ? [] : WORDS);
    for (let length = 1; length <= Math.min(12, Math.floor(count / 4)); length++) guesses.add(shortest(bestWord(list, length)));
    return [...guesses];
  }

  /** A longer word fits any text a little better by pure luck, so every letter costs something. */
  function priceOf(key) {
    if (typeof key === "number") return 0;
    return WORDS.includes(key) ? Math.log(WORDS.length) : key.length * Math.log(26);
  }

  /**
   * The best word of this length, without trying all of them. A pair of letters
   * in the message only depends on two neighbouring letters of the word, so the
   * word can be built from left to right, remembering the best way to reach
   * each letter. The word goes round, so that is done once for every first letter.
   */
  function bestWord(list, length) {
    const table = (size) => Array.from({ length }, () => new Float64Array(size));
    const alone = table(26); // alone[c][x]: worth of letter x at place c, from pairs with a word edge
    const links = table(26 * 26); // links[c][x * 26 + y]: worth of x at place c followed by y
    const isLetter = (s) => s >= 0 && s < EDGE;
    const back = (s, shift) => (s - shift + 26) % 26;

    let place = -1; // of the letter before the current one
    for (let i = 1; i < list.length; i++) {
      const [s, t] = [list[i - 1], list[i]];
      if (isLetter(s)) place = (place + 1) % length;
      const next = (place + 1) % length;
      for (let x = 0; x < 26; x++) {
        if (isLetter(s) && isLetter(t) && length > 1) {
          for (let y = 0; y < 26; y++) links[place][x * 26 + y] += PAIRS[back(s, x)][back(t, y)];
        } else if (isLetter(s)) alone[place][x] += pair(back(s, x), isLetter(t) ? back(t, x) : t);
        else if (isLetter(t)) alone[next][x] += pair(s, back(t, x));
      }
    }

    let best = { worth: -Infinity, word: "" };
    for (let first = 0; first < 26; first++) {
      let paths = [{ worth: alone[0][first], word: ALPHABET[first], last: first }];
      for (let c = 1; c < length; c++) {
        paths = Array.from(ALPHABET, (letter, y) => {
          let from = paths[0];
          let most = -Infinity;
          for (const path of paths) {
            const worth = path.worth + links[c - 1][path.last * 26 + y];
            if (worth > most) [most, from] = [worth, path];
          }
          return { worth: most + alone[c][y], word: from.word + letter, last: y };
        });
      }
      for (const { worth, word, last } of paths) {
        const total = length > 1 ? worth + links[length - 1][last * 26 + first] : worth;
        if (total > best.worth) best = { worth: total, word };
      }
    }
    return best.word;
  }

  /** "MANGOMANGO" → "MANGO" */
  function shortest(word) {
    for (let size = 1; size < word.length; size++) {
      if (word.length % size === 0 && word === word.slice(0, size).repeat(word.length / size)) return word.slice(0, size);
    }
    return word;
  }

  Object.assign(root.ChatCipher, { findKeys, findableRing, isSure });
})(globalThis);
