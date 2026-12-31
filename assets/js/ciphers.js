/**
 * Chat Cipher — rings and formats
 *
 * A "ring" scrambles text (Shift, Vigenère, Enigma…). A "format" is the way the
 * result is written down (letters, hex, emoji…). A machine is a list of rings
 * and one format; the original Chat Cipher is one Shift ring written as hex.
 *
 * Everything here is plain functions with no page code, so the tests in
 * tests/ciphers.test.js can run it in Node.
 */
(function (root) {
  "use strict";

  const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const wrap = (n) => ((n % 26) + 26) % 26;
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  /** "Café 2" → "CAFE": keys only use A–Z, so accents and spaces never matter. */
  function lettersOnly(text) {
    return text.normalize("NFD").toUpperCase().replace(/[^A-Z]/g, "");
  }

  function letterNumbers(text) {
    return Array.from(lettersOnly(text), (c) => ALPHABET.indexOf(c));
  }

  /* ── Wirings ─────────────────────────────────────────────────
   * A wiring is a list of 26 numbers: wiring[0] is where A goes, wiring[1]
   * where B goes, and so on. The wheel on the page draws exactly these lists.
   */

  const STRAIGHT = letterNumbers(ALPHABET);
  const shiftBy = (n) => STRAIGHT.map((i) => wrap(i + n));
  const always = (wiring) => () => wiring;

  /* ── Rings ───────────────────────────────────────────────────
   * Each ring has either
   *   wiring(ring) → a function giving the wiring for the 1st, 2nd, 3rd… letter
   *   order(ring, length) → for rings that move characters instead of changing them
   * "winds" marks rings that turn the whole alphabet, so the wheel can draw them
   * as a twist.
   */

  // A new ring starts with one of these. The key finder tries them too.
  const WORDS = ["MANGO", "VIOLET", "THUNDER", "LANTERN", "ORBIT", "VELVET", "COMET", "GINGER", "MARBLE"];

  const RINGS = {
    shift: {
      name: "Shift",
      about: "Moves every letter the same number of places along the alphabet.",
      winds: true,
      min: 1,
      max: 25,
      create: () => ({ type: "shift", key: 4 + Math.floor(Math.random() * 19) }),
      blank: () => ({ type: "shift", key: 1 }),
      wiring: (ring) => always(shiftBy(ring.key)),
    },
    vigenere: {
      name: "Vigenère",
      about: "A secret word gives each letter its own shift, one after the other.",
      winds: true,
      create: () => ({ type: "vigenere", key: pick(WORDS) }),
      blank: () => ({ type: "vigenere", key: "" }),
      wiring(ring) {
        const shifts = letterNumbers(ring.key).map(shiftBy);
        return (n) => (shifts.length ? shifts[n % shifts.length] : STRAIGHT);
      },
    },
    atbash: {
      name: "Atbash",
      about: "Flips the alphabet: A becomes Z, B becomes Y. No key to remember.",
      create: () => ({ type: "atbash" }),
      blank: () => ({ type: "atbash" }),
      wiring: () => always(STRAIGHT.map((i) => 25 - i)),
    },
    keyword: {
      name: "Keyword",
      about: "A secret word reshuffles the alphabet, and every letter follows it.",
      create: () => ({ type: "keyword", key: pick(WORDS) }),
      blank: () => ({ type: "keyword", key: "" }),
      wiring: (ring) => always(letterNumbers([...new Set(lettersOnly(ring.key) + ALPHABET)].join(""))),
    },
    rail: {
      name: "Rail fence",
      about: "Writes the message in a zigzag and reads it row by row. Letters move, none change.",
      min: 2,
      max: 24,
      create: () => ({ type: "rail", key: 3 }),
      blank: () => ({ type: "rail", key: 2 }),
      order(ring, length) {
        const rows = Array.from({ length: ring.key }, () => []);
        const zigzag = 2 * (ring.key - 1);
        for (let i = 0; i < length; i++) {
          const step = i % zigzag;
          rows[Math.min(step, zigzag - step)].push(i);
        }
        return rows.flat();
      },
    },
    enigma: {
      name: "Enigma",
      about: "The wartime machine: three rotors that turn with every letter you type.",
      create: () => ({
        type: "enigma",
        rotors: pick([["I", "II", "III"], ["II", "V", "I"], ["III", "I", "IV"], ["V", "III", "II"]]),
        start: Array.from({ length: 3 }, () => pick([...ALPHABET])).join(""),
        plugs: "",
      }),
      blank: () => ({ type: "enigma", rotors: ["I", "II", "III"], start: "AAA", plugs: "" }),
      wiring: enigmaWiring,
    },
  };

  /* ── Enigma ──────────────────────────────────────────────────
   * The Enigma I: each rotor's wiring, and the letter showing when it is about
   * to turn the rotor on its left. The page uses reflector B and ring settings
   * A-A-A; the other settings are here so real wartime messages can be tested.
   */

  const ROTORS = {
    I: ["EKMFLGDQVZNTOWYHXUSPAIBRCJ", "Q"],
    II: ["AJDKSIRUXBLHWTMCQGZNPYFVOE", "E"],
    III: ["BDFHJLCPRTXVZNYEIWGAKMUSQO", "V"],
    IV: ["ESOVPZJAYQUIRHXLNFTGKDCMWB", "J"],
    V: ["VZBRGITYUPSDNHLXAWMJQOFECK", "Z"],
  };

  const REFLECTORS = {
    A: "EJMZALYXVBWFCRQUONTSPIKHGD",
    B: "YRUHQSLDPXNGOKMIEBFZCWVJAT",
    C: "FVPJIAOYEDRZXWGCTKUQSBNMHL",
  };

  /** "AV BS" → a wiring that swaps A with V and B with S. */
  function plugboard(plugs) {
    const wiring = STRAIGHT.slice();
    const letters = letterNumbers(plugs);
    for (let i = 0; i + 1 < letters.length; i += 2) {
      const [a, b] = [letters[i], letters[i + 1]];
      if (wiring[a] === a && wiring[b] === b) {
        wiring[a] = b;
        wiring[b] = a;
      }
    }
    return wiring;
  }

  function enigmaWiring(ring) {
    const rotors = ring.rotors.map((name) => {
      const inward = letterNumbers(ROTORS[name][0]);
      return {
        inward,
        outward: STRAIGHT.map((i) => inward.indexOf(i)),
        turnover: ALPHABET.indexOf(ROTORS[name][1]),
      };
    });
    const settings = letterNumbers((ring.settings || "") + "AAA");
    const reflector = letterNumbers(REFLECTORS[ring.reflector || "B"]);
    const plugs = plugboard(ring.plugs || "");
    const positions = []; // positions[n]: where the rotors stand for the nth letter

    function step([left, middle, right]) {
      // The middle rotor also moves itself on: the machine's famous "double step".
      if (middle === rotors[1].turnover) return [wrap(left + 1), wrap(middle + 1), wrap(right + 1)];
      if (right === rotors[2].turnover) return [left, wrap(middle + 1), wrap(right + 1)];
      return [left, middle, wrap(right + 1)];
    }

    return function wiringAt(n) {
      while (positions.length <= n) {
        const last = positions.length ? positions[positions.length - 1] : letterNumbers(ring.start + "AAA").slice(0, 3);
        positions.push(step(last));
      }
      const offsets = positions[n].map((p, r) => p - settings[r]);
      const through = (r, direction, i) => wrap(rotors[r][direction][wrap(i + offsets[r])] - offsets[r]);
      return STRAIGHT.map((i) => {
        let signal = plugs[i];
        for (const r of [2, 1, 0]) signal = through(r, "inward", signal);
        signal = reflector[signal];
        for (const r of [0, 1, 2]) signal = through(r, "outward", signal);
        return plugs[signal];
      });
    };
  }

  /* ── Running the machine ─────────────────────────────────────── */

  /** Send text through one ring. Capitals stay capitals; other characters pass untouched. */
  function runRing(text, ring, undo) {
    const kind = RINGS[ring.type];
    if (kind.order) {
      const chars = Array.from(text);
      const out = [];
      kind.order(ring, chars.length).forEach((from, to) => {
        if (undo) out[from] = chars[to];
        else out[to] = chars[from];
      });
      return out.join("");
    }
    const wiringAt = kind.wiring(ring);
    let count = 0;
    return text.replace(/[A-Za-z]/g, (c) => {
      const base = c < "a" ? 65 : 97;
      const i = c.charCodeAt(0) - base;
      const wiring = wiringAt(count++);
      return String.fromCharCode(base + (undo ? wiring.indexOf(i) : wiring[i]));
    });
  }

  const lock = (text, rings) => rings.reduce((t, ring) => runRing(t, ring, false), text);
  const open = (text, rings) => rings.reduceRight((t, ring) => runRing(t, ring, true), text);

  /**
   * Follow the character at `index` through every ring, for the wheel to draw.
   * Returns one function per ring: wiringFor(0) is the wiring that character
   * met, wiringFor(1) the one for the next letter, and so on. Rings that only
   * move characters give null.
   */
  function trace(text, rings, index) {
    return rings.map((ring) => {
      const kind = RINGS[ring.type];
      const chars = Array.from(text);
      let wiringFor = null;
      if (kind.order) {
        index = Math.max(0, kind.order(ring, chars.length).indexOf(index));
      } else {
        const before = chars.slice(0, index).filter((c) => /[A-Za-z]/.test(c)).length;
        const wiringAt = kind.wiring(ring);
        wiringFor = (ahead) => wiringAt(before + ahead);
      }
      text = runRing(text, ring, false);
      return wiringFor;
    });
  }

  /* ── Rings as a line of text ─────────────────────────────────
   * A message sealed with a passphrase carries its own rings and keys inside
   * the encryption, so the passphrase is all the other person needs:
   *   shift:3,atbash,enigma:I-II-III:QFX:ABCD
   */

  function writeRings(rings) {
    return rings
      .map(({ type, key, rotors, start, plugs }) => {
        if (type === "enigma") return [type, rotors.join("-"), lettersOnly(start), lettersOnly(plugs)].join(":");
        if (key === undefined) return type;
        return `${type}:${typeof key === "number" ? key : lettersOnly(key)}`;
      })
      .join(",");
  }

  function readRings(line) {
    if (!line) return [];
    return line.split(",").map((part) => {
      const [type, first = "", start = "", plugs = ""] = part.split(":");
      const kind = Object.hasOwn(RINGS, type) ? RINGS[type] : null;
      const rotors = first.split("-");
      const valid =
        kind &&
        (kind.min === undefined || (/^\d+$/.test(first) && Number(first) >= kind.min && Number(first) <= kind.max)) &&
        (type !== "enigma" || (rotors.length === 3 && new Set(rotors).size === 3 && rotors.every((r) => Object.hasOwn(ROTORS, r))));
      if (!valid) throw new Error("This message uses a ring this page does not know.");
      if (type === "enigma") return { type, rotors, start: (lettersOnly(start) + "AAA").slice(0, 3), plugs: lettersOnly(plugs) };
      if (type === "atbash") return { type };
      return { type, key: kind.min === undefined ? lettersOnly(first) : Number(first) };
    });
  }

  /* ── Bytes and text ──────────────────────────────────────────── */

  const toBytes = (text) => new TextEncoder().encode(text);

  /** UTF-8 bytes back to text, or null when they are not valid UTF-8. */
  function toText(bytes) {
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    } catch {
      return null;
    }
  }

  /**
   * Messages locked with a passphrase (see vault.js) start with these two bytes.
   * No ordinary text can start with them, so the page always knows which is which.
   */
  const SEAL = [0xcc, 0x02];
  const isSealed = (bytes) => bytes[0] === SEAL[0] && bytes[1] === SEAL[1];

  const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
  const readable = (bytes) => {
    const text = toText(bytes);
    return text !== null && !CONTROL.test(text);
  };

  /* ── Hex, including messages from the original Chat Cipher ───── */

  // In the original's hex, ✨ ❌ ❓ ❗ ⭐ ☺ ♥ ❤ have the same digits as '( 'L 'S 'W +P &: &e 'd.
  // Where those stand on their own, unlike in LET'S or :'(, the symbol is far more likely.
  const TWO_FACED = /(^|[^A-Z:;=])('[(LSW]|\+P|&[:e])($|[\s!),.?]|'[(LSWd]|\+P|&[:e])|(^|\s)'d($|\s)/;

  function writeHex(bytes) {
    const pairs = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    // Someone may really mean 'W. The original never wrote spaces, so they mark such a message as ours.
    return pairs.join(TWO_FACED.test(toText(bytes) || "") ? " " : "");
  }

  function readHex(text) {
    const digits = text.replace(/[\s:,-]/g, "").toLowerCase();
    const stray = digits.match(/[^0-9a-f]/u);
    if (stray) throw new Error(`“${stray[0]}” is not a hex digit. Hex uses 0–9 and a–f.`);
    if (digits.length % 2 === 0) {
      const bytes = Uint8Array.from(digits.match(/../g) || [], (pair) => parseInt(pair, 16));
      const ours = /^(\S\S\s+)+\S\S$/.test(text.trim()) || bytes.some((b) => b > 126);
      if (isSealed(bytes) || (readable(bytes) && (ours || !TWO_FACED.test(toText(bytes))))) return { bytes };
    }
    return readOldHex(digits);
  }

  /**
   * The original Chat Cipher wrote every character as hex without marking where
   * one ends and the next begins. A letter takes two digits, but a line break
   * took one (until February 2026), a curly quote takes four and an emoji
   * eight, and its own Decrypt button could not read those back.
   *
   * So: try every way to cut the digits into characters, give unlikely
   * characters a cost, and keep the cheapest reading.
   */
  function readOldHex(digits) {
    const best = [{ cost: 0, text: "", back: -1 }];
    for (let i = 0; i < digits.length; i++) {
      if (!best[i]) continue;
      for (const size of [1, 2, 3, 4, 8]) {
        if (i + size > digits.length) break;
        const [char, price] = oldCharacter(digits.substr(i, size), best[i].text, digits.slice(i + size, i + size + 4));
        const cost = best[i].cost + price;
        if (!best[i + size] || cost < best[i + size].cost) best[i + size] = { cost, text: char, back: i };
      }
    }
    let text = "";
    for (let i = digits.length; i > 0; i = best[i].back) text = best[i].text + text;
    // What the original's own Decrypt button would have shown:
    const before = (digits.match(/..?/g) || []).map((h) => String.fromCharCode(parseInt(h, 16))).join("");
    return { text, old: true, repaired: text !== before };
  }

  /**
   * One possible character from the original's hex, and how unlikely it is.
   * `before` is the character in front of it, `after` the next few digits.
   */
  function oldCharacter(hex, before, after) {
    const code = parseInt(hex, 16);
    const char = String.fromCharCode(code);
    const impossible = ["", Infinity];

    if (hex.length === 1) {
      if (hex === "a") return ["\n", 3];
      if (hex === "9") return ["\t", 8];
      return ["", 30]; // a digit went missing somewhere
    }
    if (hex.length === 2) {
      if (code >= 0x20 && code <= 0x7e) return [char, 1];
      if (hex === "0a") return [char, 2];
      if (hex === "09") return [char, 5];
      if (code >= 0xc0 && code !== 0xd7 && code !== 0xf7) return [char, 4]; // é, à, ñ…
      if (code === 0xa1 || code === 0xbf) return [char, 5]; // ¡ and ¿
      if (code >= 0xa0) return [char, code === 0xaa ? 12 : 7]; // «, °, £…
      return [char, 25];
    }
    if (hex.length === 8) {
      const [first, second] = [parseInt(hex.slice(0, 4), 16), parseInt(hex.slice(4), 16)];
      const both = String.fromCharCode(first, second);
      if (first >= 0x2000 && first <= 0x32ff && second === 0xfe0f) return [both, 4]; // ❤️, ☀️, ⭐️
      if (first < 0xd800 || first > 0xdbff || second < 0xdc00 || second > 0xdfff) return impossible;
      return [both, first >= 0xd83c && first <= 0xd83e ? 5 : 14]; // 👍, 😂…
    }
    if (hex[0] === "0" || (code >= 0xd800 && code <= 0xdfff)) return impossible;
    if (hex.length === 3) return [char, code <= 0x17f ? 7 : code <= 0x6ff ? 10 : 15]; // œ, ş… then Greek, Cyrillic, Arabic
    if ("⚡⏰⏳⚽⛔".includes(char)) return [char, 1.5]; // rather than "&¡", "#ð", "#ó", "&½", "&Ô"
    if ("✨❌❓❗⭐☺♥❤".includes(char)) {
      const freeBefore = char === "❤" ? !/[!-~]/.test(before) : !/[A-Z:;=]/.test(before); // he'd is no ❤
      const freeAfter = /^($|20|0?a|d83|2[19ce]|3f|2[367b][0189a-f]|27(28|4c|53|57|64)|2b50|26(3a|65))/.test(after);
      return [char, freeBefore && freeAfter ? 1.5 : 9];
    }
    if (char === "…" && /^($|0?a|2[129ce]|3f)/.test(after)) return [char, 1.5]; // nobody ends a line with " &"
    if (code === 0xfe0f || code === 0x200d) return [char, 4]; // the invisible parts of emoji
    if (code >= 0x2009 && code <= 0x203a) return [char, 5]; // curly quotes, dashes…
    if (code === 0x20ac) return [char, 5]; // €
    if (code >= 0x2000 && code <= 0x2bff) {
      // ☕, ✅, ✓… cannot be read any other way when the last two digits are no character.
      const ending = code % 256;
      const alone = (ending < 0x20 && ending !== 0x0a) || (ending >= 0x7f && ending <= 0x9f);
      return [char, alone ? 3 : 9];
    }
    if (code >= 0x1e00 && code <= 0x1eff) return [char, 10];
    return [char, code >= 0x3000 && code <= 0x9fff ? 15 : 60]; // Chinese and Japanese, then the rest
  }

  /* ── Emoji ───────────────────────────────────────────────────
   * One emoji per byte value, 0 to 255. Never reorder this list: messages
   * already sent depend on it. All of them are single characters from 2018 or
   * earlier, so older phones can show them. 🔒💬 opens every sealed message.
   */

  const EMOJI = Array.from(
    "🌍🌎💬🌏🌋🌈🌂☔⚡⛄✨🔥💧🌊🌙⭐" +
      "🌟⛅🌀🌞🌛🏠🏰⛺🎡🎢🎪🚂🚌🚑🚒🚓" +
      "🍀💐🌸🌹🌺🌻🌼🌷🌱🌲🌳🌴🌵🌾🌿🍁" +
      "🍂🍃🍄🚕🚗🚜🛵🚲🛴🚦⚓⛵🛶🚤🚢🚁" +
      "🚀🍇🍈🍉🍊🍋🍌🍍🥭🍎🍏🍐🍒🍓🥝🍅" +
      "🥥🥑🥔🥕🌽🥒🥬🥦🥜🌰🍞🥐🥖🥨🥯🥞" +
      "🧀🐵🐶🐺🦊🦝🐱🦁🐯🐴🦄🦓🦌🐮🐑🦙" +
      "🦒🐘🦏🐭🐹🐰🦔🦇🐻🐨🐼🦘🦃🐔🐣🐧" +
      "🦅🦆🦢🦉🦚🦜🐸🐊🐢🦎🐍🐲🐉🦕🦖🐳" +
      "🐋🐬🐟🐠🐡🦈🐙🐚🐌🦋🐛🐜🐝🐞🦗🦂" +
      "🍔🍟🍕🌭🥪🌮🌯🥙🥚🍳🥘🍲🥗🍿🧂🍱" +
      "🍙🍚🍛🍜🍝🍣🍤🥮🍡🥟🦀🦞🦐🦑🍦🍧" +
      "🍨🍩🍪🎂🍰🧁🥧🍫🍬🍭🍮🍯🔒🥛☕🍵" +
      "🥤🎃🎄🎆🎈🎉🎊🎁🏆🏅⚽🏀🏈🎾🎳🏓" +
      "🏸🥊⛳🛷🎯🔮🎮🎲🧩🧸🃏🎭🎨🧵🧶👓" +
      "👒🎩👑👟🧦🧢🎒💎🔔🎵🎤🎧📻🎷🎸🎹"
  );
  const EMOJI_VALUE = new Map(EMOJI.map((emoji, value) => [emoji, value]));

  /** Emoji as separate characters, without the invisible extras some phones add. */
  const emojiIn = (text) => Array.from(text.replace(/[\s\ufe0f\u200d]/g, ""));

  /* ── Hidden ink ──────────────────────────────────────────────
   * Unicode has 256 "variation selectors", characters that show nothing. One of
   * them per byte, tucked in after the first character of an innocent sentence,
   * carries the whole message. MARK shows where it starts, because ordinary
   * emoji such as ❤️ can contain a selector of their own.
   */

  const MARK = 0xc1;
  const hide = (byte) => String.fromCodePoint(byte < 16 ? 0xfe00 + byte : 0xe0100 + byte - 16);
  function unhide(char) {
    const code = char.codePointAt(0);
    if (code >= 0xfe00 && code <= 0xfe0f) return code - 0xfe00;
    if (code >= 0xe0100 && code <= 0xe01ef) return code - 0xe0100 + 16;
    return -1;
  }

  /** The first character people see, whole, even when it is a family emoji. */
  function firstCharacter(text) {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      for (const { segment } of new Intl.Segmenter().segment(text)) return segment;
    }
    return Array.from(text)[0] || "";
  }

  /* ── Formats ─────────────────────────────────────────────────
   * write(bytes) gives the text to send; read(text) gives { bytes } back, or
   * { text } for old hex, and explains itself with an Error when it cannot.
   * "Letters" has neither: the scrambled text is sent as it is.
   */

  const FORMATS = {
    letters: { name: "Letters" },
    hex: {
      name: "Hex",
      write: writeHex,
      read: readHex,
    },
    base64: {
      name: "Base64",
      write: (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")),
      read(text) {
        const clean = text.replace(/\s|=+\s*$/g, "").replace(/-/g, "+").replace(/_/g, "/");
        if (/[^A-Za-z0-9+/]/.test(clean) || clean.length % 4 === 1) {
          throw new Error("This Base64 is incomplete. Copy the whole message again.");
        }
        return { bytes: Uint8Array.from(atob(clean), (c) => c.charCodeAt(0)) };
      },
    },
    numbers: {
      // Five digits hold exactly two bytes (up to 65535). A last single byte is
      // written from 65536 up, so the reader knows it stands alone.
      name: "Numbers",
      write(bytes) {
        const groups = [];
        for (let i = 0; i < bytes.length; i += 2) {
          const value = i + 1 < bytes.length ? bytes[i] * 256 + bytes[i + 1] : 65536 + bytes[i];
          groups.push(String(value).padStart(5, "0"));
        }
        return groups.join(" ");
      },
      read(text) {
        const digits = text.replace(/\s/g, "");
        if (/\D/.test(digits)) throw new Error("Only digits belong here, in groups of five.");
        if (digits.length % 5) throw new Error("A group is missing digits. Every group needs five.");
        const bytes = [];
        for (const group of digits.match(/.{5}/g) || []) {
          const value = Number(group);
          if (value >= 65536 + 256) throw new Error(`${group} is not a group this app writes. Check for a typing slip.`);
          if (value >= 65536) bytes.push(value - 65536);
          else bytes.push(value >> 8, value & 255);
        }
        return { bytes: Uint8Array.from(bytes) };
      },
    },
    emoji: {
      name: "Emoji",
      write: (bytes) => Array.from(bytes, (b) => EMOJI[b]).join(""),
      read(text) {
        const bytes = emojiIn(text).map((emoji) => {
          if (!EMOJI_VALUE.has(emoji)) throw new Error(`${emoji} is not one of this cipher’s emoji.`);
          return EMOJI_VALUE.get(emoji);
        });
        return { bytes: Uint8Array.from(bytes) };
      },
    },
    hidden: {
      name: "Hidden",
      write(bytes, cover) {
        const first = firstCharacter(cover);
        return first + [MARK, ...bytes].map(hide).join("") + cover.slice(first.length);
      },
      read(text) {
        const values = Array.from(text, unhide);
        const start = values.indexOf(MARK);
        if (start < 0) throw new Error("Nothing is hidden in this text. The app it came through may have removed it.");
        const end = values.indexOf(-1, start);
        return { bytes: Uint8Array.from(values.slice(start + 1, end < 0 ? undefined : end)) };
      },
    },
  };

  /** Look at pasted text and tell which format it is written in. */
  function sniff(text) {
    const clean = text.trim();
    if (!clean) return null;
    if (Array.from(clean, unhide).includes(MARK)) return "hidden";
    if (emojiIn(clean).every((emoji) => EMOJI_VALUE.has(emoji))) return "emoji";
    if (/^\d{5}(\s+\d{5})*$/.test(clean)) return "numbers";
    if (/^[0-9a-f\s]+$/i.test(clean) && /\d/.test(clean) && clean.length > 3) return "hex";
    if (/^[A-Za-z0-9+/_\-\r\n]{8,}={0,2}$/.test(clean)) {
      try {
        const { bytes } = FORMATS.base64.read(clean);
        if (isSealed(bytes) || readable(bytes)) return "base64";
      } catch {
        // Not Base64 after all.
      }
    }
    return "letters";
  }

  /* ── Links ───────────────────────────────────────────────────
   * A link carries the cipher text and which rings to use, never their keys:
   *   #m=<message>.shift-atbash.hex
   * Browsers do not send anything after the # to the server. The message can end
   * in "-", which chat apps leave out of a link when it comes last, so it goes first.
   */

  function writeLink(rings, format, bytes) {
    const types = rings.map((ring) => ring.type).join("-") || "none";
    const message = FORMATS.base64.write(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `#m=${message}.${types}.${format}`;
  }

  function readLink(link) {
    const [, message, rings, format] = /#m=([\w-]+)\.([a-z-]+)\.([a-z0-9]+)(?=\s|$)/.exec(link) || [];
    if (!message || !Object.hasOwn(FORMATS, format)) return null;
    const types = rings === "none" ? [] : rings.split("-");
    if (!types.every((type) => Object.hasOwn(RINGS, type))) return null;
    try {
      return { rings: types.map((type) => RINGS[type].blank()), format, ...FORMATS.base64.read(message) };
    } catch {
      return null;
    }
  }

  root.ChatCipher = Object.assign(root.ChatCipher || {}, {
    ALPHABET, WORDS, RINGS, ROTORS, FORMATS, EMOJI, SEAL,
    lettersOnly, lock, open, trace, writeRings, readRings,
    toBytes, toText, isSealed, sniff, writeLink, readLink,
  });
})(globalThis);
