# Chat Cipher

Write and read secret messages in your browser, from a simple letter shift to real encryption.

![Chat Cipher: plain text on the left, cipher text on the right, and a colour wheel between them](assets/images/preview.jpg)

Type on the left and the cipher text appears on the right. Paste a cipher text on the right and the message appears on the left. The wheel in the middle draws what the cipher really does: every coloured thread follows one letter to the letter it becomes. The key also sets the colours of the page.

## What it does

**Rings** scramble the message. Use one, or stack up to five:

| Ring | What it does |
| --- | --- |
| Shift | Moves every letter the same number of places, like the original app |
| Vigenère | A secret word gives each letter its own shift |
| Atbash | Flips the alphabet: A becomes Z |
| Keyword | A secret word reshuffles the alphabet |
| Rail fence | Writes the message in a zigzag and reads it row by row |
| Enigma | The wartime machine, with three of its five rotors and a plugboard |

**Formats** decide how the result is written: letters, hex, Base64, groups of numbers, emoji, or hidden inside an ordinary sentence. Some apps remove hidden characters, so try yours before relying on it.

**A passphrase** locks the message with real encryption. The other person needs only the passphrase, because the rings travel inside the locked message.

**Copy link** puts the message in a link. The link never contains the keys or the passphrase, and browsers do not send that part of a link to the server.

**Find the key** tries every shift or rail count when you have a message but not its key. It can also guess a Vigenère word, if the message has about ten letters for each letter of the word.

## Old messages

Paste a message from the original Chat Cipher and it opens. If you have not set a key yourself, the page finds the shift too.

It can also read messages that the original's own Decrypt button garbles. The original wrote curly quotes, dashes, € and emoji in a way it could not read back, and until February 2026 line breaks had the same problem. The hex does not say where one character ends and the next begins, so the page works out the likeliest reading. In tests on 30,000 messages made with the original's own code, more than 99.9% came back exactly as written. One thing it cannot always tell apart is `…` from a space and `&`, because the original wrote both the same way.

The original app is unchanged on the [`main`](https://github.com/FabHaguma/chatcipher/tree/main) branch.

## Is it really secret?

- **Rings alone: no.** They are puzzles. This page itself can solve some of them.
- **With a passphrase: yes**, if the passphrase is hard to guess. It uses AES-256-GCM, with the key made from the passphrase by PBKDF2-SHA-256 in 600,000 rounds, all by the browser's own Web Crypto. Nobody can recover a forgotten passphrase.

Nothing is saved, and the page's security policy stops it from sending anything anywhere.

## Run it

There is nothing to install or build. Double-click `index.html`, or open the folder with Live Server. **Copy link** only shows when the page is served over http or https.

The tests need Node 20 or newer and no packages:

```bash
node --test
```

They check, among other things, that old messages still open, that Enigma decodes two real historical messages, and that every format can be read back.

## Put it online

GitHub Pages publishes one branch at a time. To switch, open **Settings → Pages** on GitHub, choose the branch (`v2` for this version, `main` for the original) with the folder `/ (root)`, and save. The address stays the same.

## Files

```text
index.html                  the page
manifest.webmanifest        name and icon for "Add to home screen"
assets/css/styles.css       all styling; one number, --hue, sets every colour
assets/js/ciphers.js        rings, formats, links, and reading old messages
assets/js/vault.js          passphrase encryption
assets/js/keyfinder.js      finding a forgotten key
assets/js/wheel.js          drawing and turning the wheel
assets/js/main.js           connects all of it to the page
assets/fonts, assets/images
tests/ciphers.test.js
```

Three things must never change, or messages already sent stop opening: the order of the emoji list, the number of PBKDF2 rounds, and the layout of locked messages.

## Credits

- Fonts: Atkinson Hyperlegible Next and Mono, under the [SIL Open Font License](assets/fonts/OFL.txt).
- The letter statistics in the key finder were counted from [Tatoeba](https://tatoeba.org) sentences ([CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/)).

Released under the [Apache License 2.0](LICENSE).
