/**
 * Run with:  node --test
 * No packages to install; it uses Node's built-in test runner.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

require("../assets/js/ciphers.js");
require("../assets/js/vault.js");
require("../assets/js/keyfinder.js");

const {
  ALPHABET, WORDS, EMOJI, FORMATS, RINGS,
  lock, open, trace, writeRings, readRings, toBytes, toText, isSealed, sniff, writeLink, readLink,
  seal, unseal, findKeys, isSure,
} = globalThis.ChatCipher;

/* ── The original app, copied from its two published versions ── */

const original = {
  caesarShift(text, shift) {
    let result = "";
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c >= 65 && c <= 90) result += String.fromCharCode(((c - 65 + shift) % 26) + 65);
      else if (c >= 97 && c <= 122) result += String.fromCharCode(((c - 97 + shift) % 26) + 97);
      else result += text.charAt(i);
    }
    return result;
  },
  // August 2024 to February 2026: no padding, so a line break became one digit.
  toHex2024(str) {
    let hex = "";
    for (let i = 0; i < str.length; i++) hex += str.charCodeAt(i).toString(16);
    return hex;
  },
  // February 2026 onwards: at least two digits per character.
  toHex2026(str) {
    let hex = "";
    for (let i = 0; i < str.length; i++) hex += str.charCodeAt(i).toString(16).padStart(2, "0");
    return hex;
  },
  encrypt2024: (text, shift) => original.toHex2024(original.caesarShift(text, shift)),
  encrypt2026: (text, shift) => original.toHex2026(original.caesarShift(text, shift)),
};

const shiftRing = (key) => ({ type: "shift", key });

/** What the page does with pasted cipher text that has no passphrase. */
function decipher(cipher, rings, format = sniff(cipher)) {
  const read = format === "letters" ? { text: cipher } : FORMATS[format].read(cipher);
  return open(read.text ?? toText(read.bytes), rings);
}

const MESSAGES = [
  "Hello Bob, call me at 5!",
  "Meet me at the old bridge at nine.",
  "I’m on my way 👍 see you in 10 min",
  "It costs 20€ – ok? “Fine”, she said — then left.",
  "First line\nSecond line\n\nA new paragraph, with more words.",
  "Déjà vu à Noël, garçon. Ça va très bien, mon cœur !",
  "Muraho! Amakuru yawe? Ndagukunda cyane ❤️",
  "Shopping:\n- milk\n- 2 kg rice\n- soap 🧼\nThanks & see you later 😂😂",
  "Password: x7#Kp_2'~ (don't share) 100% \\o/ {a} [b] <c> | ^ `",
  "👨‍👩‍👧 the whole family ☀️ is coming ✓",
  "Happy birthday!! 🎂✨\n\nI'd say ‘finally’ 😅\nSee you ☕ 👍🏽 ⭐️",
];

/* ── Old messages ─────────────────────────────────────────────── */

test("messages from both versions of the original app open, whatever they contain", () => {
  for (const message of MESSAGES) {
    for (let key = 1; key <= 25; key++) {
      for (const version of ["encrypt2024", "encrypt2026"]) {
        const old = original[version](message, key);
        assert.equal(sniff(old), "hex");
        assert.equal(decipher(old, [shiftRing(key)]), message, `${version}, shift ${key}`);
      }
    }
  }
});

test("where the original wrote two texts identically, we read what it would have shown", () => {
  // "wait… what" and "wait & what" both became 2026 20; nothing in the message can tell them apart.
  assert.equal(original.encrypt2026("wait… what", 5), original.encrypt2026("wait & what", 5));
  assert.equal(decipher(original.encrypt2026("wait… what", 5), [shiftRing(5)]), "wait & what");
  // At the end of a line " &" makes no sense, so in a message that is clearly old it is read as an ellipsis.
  assert.equal(decipher(original.encrypt2026("I’m thinking…\nOK", 5), [shiftRing(5)]), "I’m thinking…\nOK");
});

test("emoji whose digits spell ordinary characters are recognised in old messages", () => {
  for (const message of ["Good night ✨", "✨ hello ✨✨", "Attention❗", "Really❓❗", "No ❌", "⭐⭐⭐ great", "I ❤ you", "love♥", "Salut☺ ça va", "Yes ❗\nOk ❓", "Je t’aime ❤", "Go ⭐⚡ now ❗☕", "❤✅"]) {
    for (const version of ["encrypt2024", "encrypt2026"]) {
      assert.equal(decipher(original[version](message, 9), [shiftRing(9)]), message, version);
    }
  }
});

test("ordinary text that resembles those emoji stays as it is", () => {
  for (const message of ["LET'S GO", "I'd like that, he'd too", "so sad :'(", "the letter 'S' is next", "C+P and R&e", "It's 'W'", "CAN'T STOP :'( I’m sorry"]) {
    for (const version of ["encrypt2024", "encrypt2026"]) {
      assert.equal(decipher(original[version](message, 9), [shiftRing(9)]), message, version);
    }
  }
});

test("whatever is written here comes back exactly, even text the reader would suspect", () => {
  const parts = ["'(", "'L", "'S", "'W", "'d", "+P", "&:", "&e", " ", " ", "a", "B", ".", "é", "❗", "\n"];
  let seed = 7;
  const pick = () => parts[(seed = (seed * 16807) % 2147483647) % parts.length];
  for (let i = 0; i < 3000; i++) {
    const bytes = toBytes(Array.from({ length: 1 + (i % 9) }, pick).join(""));
    assert.deepEqual(FORMATS.hex.read(FORMATS.hex.write(bytes)).bytes, bytes, toText(bytes));
  }
});

test("for ordinary text, the new hex output is identical to the original's", () => {
  const message = "Meet me at the old bridge at nine. Bring 2 coffees & the KEY!";
  for (let key = 1; key <= 25; key++) {
    const now = FORMATS.hex.write(toBytes(lock(message, [shiftRing(key)])));
    assert.equal(now, original.encrypt2026(message, key));
    assert.equal(now, original.encrypt2024(message, key));
  }
});

test("a repaired old message is reported as repaired, an ordinary one is not", () => {
  assert.equal(FORMATS.hex.read(original.encrypt2026("I’m here", 4)).repaired, true);
  assert.equal(FORMATS.hex.read(original.encrypt2026("Déjà vu", 4)).repaired, false);
  assert.equal(FORMATS.hex.read(original.encrypt2026("Hello", 4)).old, undefined);
});

/* ── Rings ────────────────────────────────────────────────────── */

test("rings match published examples", () => {
  assert.equal(lock("HELLO, world", [shiftRing(3)]), "KHOOR, zruog");
  assert.equal(lock("attackatdawn", [{ type: "vigenere", key: "Lemon" }]), "lxfopvefrnhr");
  assert.equal(lock("Hello", [{ type: "atbash" }]), "Svool");
  assert.equal(lock("flee at once", [{ type: "keyword", key: "zebras" }]), "siaa zq lkba");
  assert.equal(lock("WEAREDISCOVEREDFLEEATONCE", [{ type: "rail", key: 3 }]), "WECRLTEERDSOEEFEAOCAIVDEN");
});

test("Enigma matches a real machine", () => {
  const plain = { type: "enigma", rotors: ["I", "II", "III"], start: "AAA", plugs: "" };
  assert.equal(lock("AAAAA", [plain]), "BDZGO");

  // Example from the German army's 1930 instruction manual.
  const manual = { type: "enigma", rotors: ["II", "I", "III"], start: "ABL", plugs: "AM FI NV PS TU WZ", settings: "XMV", reflector: "A" };
  assert.equal(
    open("GCDSEAHUGWTQGRKVLFGXUCALXVYMIGMMNMFDXTGNVHVRMMEVOUYFZSLRHDRRXFJWCFHUHMUNZEFRDISIKBGPMYVXUZ", [manual]),
    "FEINDLIQEINFANTERIEKOLONNEBEOBAQTETXANFANGSUEDAUSGANGBAERWALDEXENDEDREIKMOSTWAERTSNEUSTADT"
  );

  // A message sent during Operation Barbarossa, 7 July 1941.
  const army = { type: "enigma", rotors: ["II", "IV", "V"], start: "BLA", plugs: "AV BS CG DL FU HZ IN KM OW RX", settings: "BUL", reflector: "B" };
  assert.match(open("EDPUDNRGYSZRCXNUYTPOMRMBOFKTBZREZKMLXLVEFGUEYSIOZVEQMIKUBPMMYLKLTTDEISMDICAGYKUACTCDOMOHWXMUUIAUBSTSLRNBZSZWNRFXWFYSSXJZVIJHIDISHPRKLKAYUPADTXQSPINQMATLPIFSVKDASCTACDPBOPVHJK", [army]), /^AUFKLXABTEILUNGXVONXKURTINOWAXKURTINOWAXNORDWESTLXSEBEZX/);
});

test("every ring, and any stack of rings, gives the message back", () => {
  const stacks = Object.values(RINGS).map((ring) => [ring.create()]);
  for (let i = 0; i < 150; i++) {
    const types = Object.values(RINGS);
    stacks.push(Array.from({ length: 1 + (i % 5) }, () => types[Math.floor(Math.random() * types.length)].create()));
  }
  for (const rings of stacks) {
    for (const message of ["", "a", "Hi", ...MESSAGES]) assert.equal(open(lock(message, rings), rings), message, JSON.stringify(rings));
  }
});

test("a ring with an empty word leaves the message alone instead of failing", () => {
  assert.equal(lock("Hello", [RINGS.vigenere.blank()]), "Hello");
  assert.equal(lock("Hello", [RINGS.keyword.blank()]), "Hello");
});

test("rings survive being written into a sealed message, and nonsense is refused", () => {
  const rings = Object.values(RINGS).map((ring) => ring.create());
  rings.push({ type: "enigma", rotors: ["V", "I", "III"], start: "QFX", plugs: "AB CD" });
  const copy = readRings(writeRings(rings));
  for (const message of MESSAGES) assert.equal(open(lock(message, rings), copy), message);
  assert.deepEqual(readRings(""), []);
  for (const bad of ["shift:0", "shift:26", "shift:x", "shift", "rail:1", "rail:9999999", "enigma:I-I-II:AAA:", "enigma:I-II-IX:AAA:", "toString", "nope:3"]) {
    assert.throws(() => readRings(bad), /does not know/, bad);
  }
});

test("the wheel follows the same path as the message", () => {
  const rings = [RINGS.vigenere.create(), RINGS.rail.create(), RINGS.enigma.create(), RINGS.atbash.create()];
  const message = "Follow, this ONE letter";
  const chars = Array.from(message);
  const locked = Array.from(lock(message, rings));
  chars.forEach((char, index) => {
    if (!/[a-z]/i.test(char)) return;
    let letter = ALPHABET.indexOf(char.toUpperCase());
    for (const wiringFor of trace(message, rings, index)) if (wiringFor) letter = wiringFor(0)[letter];
    const landed = RINGS.rail.order(rings[1], chars.length).indexOf(index);
    assert.equal(locked[landed].toUpperCase(), ALPHABET[letter]);
  });
});

/* ── Formats ──────────────────────────────────────────────────── */

test("every format carries any bytes, and is recognised when pasted", () => {
  for (const [id, format] of Object.entries(FORMATS)) {
    if (!format.write) continue;
    for (let length = 0; length < 70; length++) {
      const bytes = crypto.getRandomValues(new Uint8Array(length));
      assert.deepEqual(FORMATS[id].read(id === "hex" ? "cc02" + format.write(bytes) : format.write(bytes, "See you ❤️")).bytes, id === "hex" ? Uint8Array.from([0xcc, 2, ...bytes]) : bytes, id);
    }
    for (const message of MESSAGES) {
      const written = format.write(toBytes(message), "😊 See you soon");
      assert.equal(sniff(written), id, message);
      assert.equal(decipher(written, []), message);
    }
  }
});

test("ordinary sentences are not mistaken for a code", () => {
  for (const text of [...MESSAGES, "Khoor Ere, fdoo ph", "password", "added", "Fkdw", "12", "a"]) {
    assert.equal(sniff(text), "letters", text);
  }
  assert.equal(sniff("   "), null);
});

test("the emoji list is complete and has no doubles", () => {
  assert.equal(EMOJI.length, 256);
  assert.equal(new Set(EMOJI).size, 256);
  assert.equal(EMOJI[0xcc] + EMOJI[0x02], "🔒💬");
});

test("a hidden message leaves the visible sentence unchanged", () => {
  for (const cover of ["See you soon", "❤️ you", "👨‍👩‍👧 dinner?", "é", "😊"]) {
    const written = FORMATS.hidden.write(toBytes("Meet at nine"), cover);
    assert.equal(written.replace(/[\u{fe00}-\u{fe0f}\u{e0100}-\u{e01ef}]/gu, ""), cover.replace(/\ufe0f/g, ""));
    assert.equal(toText(FORMATS.hidden.read(written).bytes), "Meet at nine");
  }
});

test("damaged input is explained, not garbled", () => {
  assert.throws(() => FORMATS.hex.read("48656z"), /“z” is not a hex digit/);
  assert.throws(() => FORMATS.numbers.read("18533 2766"), /missing digits/);
  assert.throws(() => FORMATS.numbers.read("99999"), /not a group/);
  assert.throws(() => FORMATS.emoji.read("🌍🦄🏳"), /not one of/);
  assert.throws(() => FORMATS.hidden.read("just text"), /Nothing is hidden/);
  assert.throws(() => FORMATS.base64.read("SGVsb"), /incomplete/);
});

/* ── Links ────────────────────────────────────────────────────── */

test("a link carries the message and the ring types but never a key", () => {
  const rings = [{ type: "vigenere", key: "SECRETWORD" }, { type: "atbash" }];
  const bytes = toBytes(lock("Meet at nine ❤️", rings));
  const link = writeLink(rings, "emoji", bytes);
  assert.ok(!/secretword/i.test(link));
  const read = readLink("https://example.org/chatcipher/" + link);
  assert.deepEqual(read.rings, [{ type: "vigenere", key: "" }, { type: "atbash" }]);
  assert.equal(read.format, "emoji");
  assert.deepEqual(read.bytes, bytes);
  assert.deepEqual(readLink(`Look: https://example.org/${link} what does it say?`).bytes, bytes);
  for (const bad of ["", "#", "#m=", "#m=QUJD.constructor.hex", "#m=QUJD.shift.toString", "#m=A.shift.hex"]) assert.equal(readLink(bad), null, bad);
});

/* ── Passphrase ───────────────────────────────────────────────── */

test("a sealed message opens with its passphrase only", async () => {
  const sealed = await seal(toBytes("Meet at nine"), "four quiet blue rivers");
  assert.ok(isSealed(sealed));
  assert.equal(toText(await unseal(sealed, "four quiet blue rivers")), "Meet at nine");
  assert.equal(toText(await unseal(sealed, "  four quiet blue rivers ")), "Meet at nine");
  await assert.rejects(unseal(sealed, "Four quiet blue rivers"), /passphrase/);

  const changed = sealed.slice();
  changed[changed.length - 1] ^= 1;
  await assert.rejects(unseal(changed, "four quiet blue rivers"), /passphrase/);
  await assert.rejects(unseal(sealed.slice(0, 20), "four quiet blue rivers"), /incomplete/);
});

test("sealing the same message twice never gives the same result", async () => {
  const [a, b] = [await seal(toBytes("Hi"), "same words"), await seal(toBytes("Hi"), "same words")];
  assert.notDeepEqual(a, b);
});

/* ── Finding a forgotten key ──────────────────────────────────── */

test("the key of an old message is found, in several languages", () => {
  for (const message of [
    "Hello Bob, call me at 5!",
    "Je serai là vers neuf heures, attends-moi",
    "Muraho, amakuru yawe? Ndaza ejo mu gitondo",
    "Habari za asubuhi, tutaonana kesho jioni",
    "Nos vemos en la plaza a las nueve",
  ]) {
    for (let key = 1; key <= 25; key++) {
      const cipher = original.encrypt2026(message, key);
      const found = findKeys(FORMATS.hex.read(cipher).text ?? toText(FORMATS.hex.read(cipher).bytes), [shiftRing(3)]);
      assert.equal(found[0].rings[0].key, key, message);
      assert.equal(found[0].text, message);
      assert.ok(isSure(found), message);
    }
  }
});

test("random letters are never reported as solved", () => {
  let sure = 0;
  for (let i = 0; i < 300; i++) {
    const noise = Array.from({ length: 12 + (i % 30) }, () => ALPHABET[Math.floor(Math.random() * 26)]).join("");
    if (isSure(findKeys(noise, [shiftRing(3)]))) sure++;
  }
  assert.ok(sure <= 6, `${sure} of 300 looked solved`);
});

test("rail fence and Vigenère keys can be found too", () => {
  const long = "The old bridge is closed this week, so take the road by the river and wait near the mill. I will bring the papers and some coffee.";
  const rail = { type: "rail", key: 5 };
  assert.equal(findKeys(lock(long, [rail]), [{ type: "rail", key: 2 }])[0].text, long);
  for (const key of ["KIGALI", "UMBRELLA", "BLUE"]) {
    const found = findKeys(lock(long, [{ type: "vigenere", key }]), [{ type: "vigenere", key: "" }]);
    assert.equal(found[0].key, key);
    assert.equal(found[0].text, long);
    assert.ok(isSure(found), key);
  }
});

test("a Vigenère word is found from about ten letters of message per letter of the word", () => {
  const message = "Meet me at the old bridge at nine and bring the blue umbrella with you";
  const found = findKeys(lock(message, [{ type: "vigenere", key: "KIGALI" }]), [{ type: "vigenere", key: "" }]);
  assert.equal(found[0].key, "KIGALI");
  assert.equal(found[0].text, message);
});

test("a short Vigenère message is solved only when its word was never changed, and never called sure", () => {
  const short = "Meet me at the old bridge at nine.";
  const solve = (key) => findKeys(lock(short, [{ type: "vigenere", key }]), [{ type: "vigenere", key: "" }]);
  for (const key of WORDS) assert.equal(solve(key)[0].text, short, key);
  for (const key of [...WORDS, "KIGALI", "UMBRELLA"]) assert.ok(!isSure(solve(key)), key);
  assert.deepEqual(findKeys("Abc", [{ type: "vigenere", key: "" }]), []);
});
