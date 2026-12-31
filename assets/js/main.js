/**
 * Chat Cipher — the page
 *
 * Both fields are live. Write on the plain side and the cipher side follows;
 * write or paste on the cipher side and the plain side follows. `state.from` is
 * the side the person last wrote in, and the other side is the result.
 */
(function () {
  "use strict";

  const {
    ALPHABET, RINGS, ROTORS, FORMATS,
    lettersOnly, lock, open, trace, writeRings, readRings,
    toBytes, toText, isSealed, sniff, writeLink, readLink,
    seal, unseal, inventPassphrase, canSeal,
    findKeys, findableRing, isSure,
    createWheel, drawStill, hueOf,
  } = globalThis.ChatCipher;

  const $ = (id) => document.getElementById(id);
  const plain = $("plain");
  const cipher = $("cipher");
  const passphrase = $("passphrase");
  const cover = $("cover");

  const MAX_RINGS = 5;
  const COVER = "See you soon 😊";

  // Every ring gets a number, so the wheel can tell a ring that turned from a new one.
  let lastId = 0;
  const withId = (ring) => ({ id: ++lastId, ...ring });

  const state = {
    from: "plain",
    rings: [withId({ type: "shift", key: 3 })],
    format: "hex",
    passphrase: "",
    bytes: null, // the message as it travels, whichever format it is written in
    scrambled: null, // a received message with the rings still on it
    keyChosen: false, // the person set a key, so pasting must not change it
    pasted: false, // the next reading is of freshly pasted text
    puzzle: false, // it came by link, so do not give the answer away
  };

  /** An incoming message may not be locked, whatever is still in the passphrase field. */
  const isLocked = () => (state.from === "cipher" && state.bytes ? isSealed(state.bytes) : Boolean(state.passphrase));

  /* ── The two directions ──────────────────────────────────────── */

  let run = 0; // numbers each update, so a slow one never overwrites a newer one
  let working = Promise.resolve();

  function update() {
    const mine = ++run;
    showMachine();
    showSettings();
    // Stretching a passphrase takes a moment; only say so when it is noticeable.
    const slow = setTimeout(() => setBusy(true), 80);
    working = (state.from === "plain" ? lockMessage(mine) : openMessage(mine)).finally(() => {
      clearTimeout(slow);
      if (mine !== run) return;
      setBusy(false);
      showNotes();
      showResult();
    });
    return working;
  }

  async function lockMessage(mine) {
    const message = plain.value;
    say("plain", "");
    say("cipher", "");
    state.scrambled = null;
    if (!message) {
      state.bytes = null;
      cipher.value = "";
      return;
    }
    const scrambled = lock(message, state.rings);
    const bytes = state.passphrase
      ? await seal(toBytes(`${writeRings(state.rings)}\n${scrambled}`), state.passphrase)
      : toBytes(scrambled);
    if (mine !== run) return;
    state.bytes = bytes;
    cipher.value = writeDown(bytes);
    adviseSender(message, scrambled);
  }

  async function openMessage(mine) {
    const written = cipher.value;
    const pasted = state.pasted;
    state.pasted = false;
    state.bytes = null;
    state.scrambled = null;
    say("plain", "");
    say("cipher", "");

    let text = "";
    if (written.trim()) {
      try {
        const read = state.format === "letters" ? { text: written } : FORMATS[state.format].read(written);
        state.bytes = read.bytes ?? toBytes(read.text);
        if (read.repaired) say("plain", "An old message. Its line breaks and symbols are restored.");

        if (isSealed(state.bytes)) {
          text = await openSealed(mine);
          if (mine !== run) return;
        } else {
          text = read.text ?? toText(read.bytes);
          if (text === null) throw new Error("This does not decode to text. Part of it may be missing.");
          state.scrambled = text;
          if (pasted && !state.keyChosen) useSureKey();
        }
      } catch (error) {
        if (mine !== run) return;
        text = "";
        say(error.side || "cipher", error.message);
      }
    }
    if (text === null) return; // waiting for a passphrase
    plain.value = open(text, state.rings);
    if (state.scrambled !== null) adviseReader();
  }

  /** Returns the text, or null while there is no passphrase to try. */
  async function openSealed(mine) {
    if (!state.passphrase) {
      plain.value = "";
      say("plain", "This message is locked with a passphrase.", "Enter it", () => passphrase.focus());
      return null;
    }
    try {
      const opened = toText(await unseal(state.bytes, state.passphrase));
      if (mine !== run) return null;
      const cut = opened.indexOf("\n");
      const rings = readRings(opened.slice(0, cut));
      if (writeRings(rings) !== writeRings(state.rings)) setRings(rings);
      return opened.slice(cut + 1);
    } catch (error) {
      error.side = "plain";
      throw error;
    }
  }

  function writeDown(bytes) {
    if (state.format === "letters") return toText(bytes);
    return FORMATS[state.format].write(bytes, cover.value.trim() || COVER);
  }

  /** The same message, written another way: nothing needs locking again. */
  function rewrite() {
    if (state.bytes) {
      cipher.value = writeDown(state.bytes);
      showResult();
    } else {
      update();
    }
  }

  /* ── Notes under the fields ──────────────────────────────────── */

  const notes = { plain: { text: "" }, cipher: { text: "" } };

  /** Decide what the note under a field says, with an optional button at the end. */
  function say(side, text, action = "", onAction = null) {
    notes[side] = { text, action, onAction };
  }

  /** Put the notes on the page. Screen readers read every change out, so only real ones count. */
  function showNotes() {
    for (const side of ["plain", "cipher"]) {
      const note = $(`${side}-note`);
      const { text, action } = notes[side];
      if (note.textContent === (action ? `${text} ${action}` : text)) continue;
      note.textContent = text;
      if (!action) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = action;
      button.addEventListener("click", () => notes[side].onAction());
      note.append(" ", button);
    }
  }

  function adviseSender(message, scrambled) {
    if (state.format === "hidden") {
      say("cipher", `${state.bytes.length + 1} invisible characters are tucked inside. Some apps remove them, so test yours first.`);
    } else if (!state.passphrase && message === scrambled && /[a-z]/i.test(message)) {
      say("cipher", "Nothing is scrambled yet. Add a ring or a passphrase.");
    } else if (state.format === "letters" && scrambled !== scrambled.trim()) {
      say("cipher", "This starts or ends with a space, which chat apps may cut off. Hex is safer.");
    }
  }

  function adviseReader() {
    const found = state.puzzle ? null : sureKey();
    if (found && !inUse(found)) say("plain", `${keyName(found)} looks right.`, "Use it", () => useKey(found));
  }

  /* ── Finding keys ────────────────────────────────────────────── */

  let searched = { text: null };

  /** All keys for the message on the cipher side; remembered, because turning the wheel asks often. */
  function likelyKeys(rings) {
    if (searched.text !== state.scrambled) searched = { text: state.scrambled };
    return (searched[rings.map((ring) => ring.type)] ||= findKeys(state.scrambled, rings));
  }

  /**
   * The key that clearly makes sense, if there is one. Tries the rings on the
   * page first, and then a plain Shift: that is what the original app used, and
   * its messages should open whatever this page is set to.
   */
  function sureKey() {
    for (const rings of [state.rings, [RINGS.shift.blank()]]) {
      const at = findableRing(rings);
      if (at < 0 || rings[at].type === "vigenere") continue; // guessing words takes too long to do unasked
      const found = likelyKeys(rings);
      if (isSure(found)) return found[0];
    }
    return null;
  }

  const inUse = ({ rings }) => writeRings(rings) === writeRings(state.rings);

  function keyName({ rings, key }) {
    const { type } = rings[findableRing(rings)];
    return type === "rail" ? `${key} rails` : type === "vigenere" ? key : `Shift ${key}`;
  }

  /** After pasting: when one key clearly makes sense, set it straight away. */
  function useSureKey() {
    const found = sureKey();
    if (!found) return;
    if (!inUse(found)) setRings(found.rings);
    say("plain", `Found the key: ${keyName(found).toLowerCase()}. ${notes.plain.text}`.trim());
  }

  /** The person picked one of the keys on offer. */
  function useKey({ rings }) {
    setRings(rings);
    state.keyChosen = true;
    update();
  }

  $("find-key").addEventListener("click", () => {
    const list = $("key-choices");
    const found = likelyKeys(state.rings);
    list.replaceChildren(
      ...found.map((option) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        const name = document.createElement("strong");
        const preview = document.createElement("span");
        button.type = "button";
        button.className = "key-choice";
        name.textContent = keyName(option);
        preview.textContent = option.text.slice(0, 160);
        button.append(name, preview);
        button.addEventListener("click", () => {
          $("key-dialog").close();
          useKey(option);
        });
        item.append(button);
        return item;
      })
    );
    $("key-dialog-help").textContent = !found.length
      ? "The message is too short to guess the word."
      : isSure(found)
        ? "The most likely key comes first."
        : typeof found[0].key === "string"
          ? "The message is short for guessing a whole word, so the right one may be missing."
          : "None of them stands out, so look through them all.";
    $("key-dialog").showModal();
    $("key-dialog").scrollTop = 0;
  });

  /* ── The wheel, the colours and the name ─────────────────────── */

  const wheel = createWheel({
    canvas: $("wheel"),
    hub: { from: $("hub-from"), to: $("hub-to") },
    onTurn(id, key) {
      const ring = state.rings.find((other) => other.id === id);
      if (!ring || ring.key === key) return;
      ring.key = key;
      state.keyChosen = true;
      showKeys();
      changedRings();
    },
  });

  function showMachine() {
    $("hub").classList.toggle("is-sealed", isLocked());
    $("hub").classList.toggle("is-opening", state.from === "cipher");
    showWheel();

    // The page takes the colour of the letter that A turns into.
    let letter = 0;
    for (const wiringFor of trace("", state.rings, 0)) if (wiringFor) letter = wiringFor(0)[letter];
    setHue(hueOf(letter));
  }

  function showWheel() {
    // Show the machine as it stands at the letter before the cursor.
    const text = plain.value;
    const end = document.activeElement === plain ? plain.selectionStart : text.length;
    const index = Math.max(0, Array.from(text.slice(0, end)).length - 1);
    const wirings = trace(text, state.rings, index);
    const rings = state.rings.map((ring, i) => ({ id: ring.id, type: ring.type, key: ring.key, wiringFor: wirings[i] }));
    // The dust of a locked message settles differently for every message.
    const seal = (state.bytes || []).slice(18, 22).reduce((sum, byte) => sum * 256 + byte, 1);
    wheel.show(rings, isLocked() ? seal : null);
  }

  let hue = hueOf(3);

  function setHue(target) {
    hue += ((((target - hue) % 360) + 540) % 360) - 180; // the short way round
    document.documentElement.style.setProperty("--hue", hue.toFixed(1));
    clearTimeout(setHue.timer);
    setHue.timer = setTimeout(paintBrowserBar, 600);
  }

  /** Phones colour their address bar with theme-color; keep it on the page's palette. */
  function paintBrowserBar() {
    const swatch = document.createElement("canvas").getContext("2d");
    swatch.fillStyle = getComputedStyle(document.querySelector(".side-plain")).backgroundColor;
    swatch.fillRect(0, 0, 1, 1);
    const [r, g, b] = swatch.getImageData(0, 0, 1, 1).data;
    document.querySelector('meta[name="theme-color"]').content = `rgb(${r}, ${g}, ${b})`;
  }

  /* ── Everything that depends on the result ───────────────────── */

  function setBusy(busy) {
    document.querySelector(".stage").classList.toggle("is-busy", busy);
    for (const button of document.querySelectorAll(".actions button")) button.disabled = busy;
  }

  const visibleLength = (text) => text.replace(/[\u{fe00}-\u{fe0f}\u{e0100}-\u{e01ef}]/gu, "").length;

  function fit(field, large, medium, small) {
    const length = visibleLength(field.value);
    field.dataset.size = length <= large ? "xl" : length <= medium ? "l" : length <= small ? "m" : "s";
    if (CSS.supports("field-sizing", "content")) return;
    field.style.setProperty("--height", "auto");
    field.style.setProperty("--height", `${field.scrollHeight}px`);
  }

  function showResult() {
    fit(plain, 60, 150, 340);
    fit(cipher, 60, 180, 420);
    cipherLength = cipher.value.length;

    const receiving = state.from === "cipher";
    $("copy-plain").hidden = !plain.value;
    $("copy-plain").classList.toggle("button-main", receiving);
    $("clear").hidden = !plain.value && !cipher.value;
    $("find-key").hidden = state.scrambled === null || findableRing(state.rings) < 0 || !/[a-z]/i.test(state.scrambled);
    $("copy-cipher").hidden = !cipher.value;
    $("copy-cipher").classList.toggle("button-main", !receiving);
    $("copy-link").hidden = !state.bytes || location.protocol === "file:";
    $("paste").hidden = Boolean(cipher.value) || !navigator.clipboard?.readText;

    $("mark-cipher").textContent = isLocked()
      ? state.bytes && isSealed(state.bytes)
        ? FORMATS.base64.write(state.bytes.slice(30, 38)).slice(0, 10)
        : "•••• ••••••"
      : lock("Chat Cipher", state.rings);

    // Again, because a message can bring its own rings.
    showMachine();
    showSettings();
  }

  function showSettings() {
    for (const button of document.querySelectorAll("[data-preset]")) {
      button.setAttribute("aria-pressed", String(matches(PRESETS[button.dataset.preset])));
    }
    $("rings-help").textContent =
      state.rings.length >= MAX_RINGS
        ? `${MAX_RINGS} rings is the most the wheel can show.`
        : state.rings.some((ring) => ring.type === "shift")
          ? "You can also turn the wheel by hand."
          : "";
    document.querySelector('[name="format"][value="letters"]').disabled = Boolean(state.passphrase);
    $("passphrase-help").textContent = passphraseHelp();
  }

  /* ── Writing in the fields ───────────────────────────────────── */

  /** Once the message changes, the link it came from no longer matches. */
  function forgetLink() {
    state.puzzle = false;
    if (!location.hash) return;
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      // Some browsers refuse this for local files; the old address does no harm.
    }
  }

  plain.addEventListener("input", () => {
    state.from = "plain";
    forgetLink();
    const typed = Array.from(plain.value.slice(0, plain.selectionStart)).pop() || "";
    if (/[a-z]/i.test(typed)) wheel.spotlight(ALPHABET.indexOf(typed.toUpperCase()), 1100);
    update();
  });

  let cipherLength = 0; // before this keystroke; showResult keeps it current

  cipher.addEventListener("input", (event) => {
    // Phone keyboards paste as if typing, so a sudden jump in length counts too.
    const jumped = cipher.value.length - cipherLength > 4;
    if (jumped || /^insertFrom(Paste|Drop)/.test(event.inputType)) receive(cipher.value);
    else {
      state.from = "cipher";
      update();
    }
  });

  /** Cipher text arrived in one piece: work out what it is. */
  function receive(text) {
    forgetLink();
    const link = readLink(text);
    if (link) return loadLink(link);
    state.from = "cipher";
    state.pasted = true;
    setFormat(sniff(text) || state.format);
    return update().then(showPlain);
  }

  /** On a phone the message that just opened can be out of sight, further up the page. */
  function showPlain() {
    const { top, bottom } = plain.getBoundingClientRect();
    const { offsetTop, height } = visualViewport;
    if (state.from !== "cipher" || !plain.value || (top >= offsetTop && bottom <= offsetTop + height)) return;
    document.activeElement.blur(); // also puts the on-screen keyboard away
    plain.scrollIntoView({ block: "center" });
  }

  function loadLink({ rings, format, bytes }) {
    state.from = "cipher";
    state.puzzle = !isSealed(bytes);
    if (state.puzzle) setRings(rings);
    setFormat(format === "hidden" || (format === "letters" && !state.puzzle) ? "base64" : format);
    cipher.value = writeDown(bytes);
    update().then(() => {
      if (!state.puzzle) return passphrase.focus({ preventScroll: true });
      const turnable = state.rings.some((ring) => ring.type === "shift");
      say("plain", turnable ? "Set the sender’s key to read this, or turn the wheel until it makes sense." : "Set the sender’s key to read this.");
      showNotes();
    });
  }

  document.addEventListener("selectionchange", () => {
    if (document.activeElement === plain) showWheel();
  });

  /* ── Buttons under the fields ────────────────────────────────── */

  /** Make sure the last keystrokes, and a passphrase still being typed, are in the result. */
  async function settled() {
    applyPassphrase();
    await working;
  }

  async function copy(button, getText) {
    await settled();
    const text = getText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Older browsers, and pages opened over plain http.
      const helper = document.createElement("textarea");
      helper.value = text;
      document.body.append(helper);
      helper.select();
      document.execCommand("copy");
      helper.remove();
      button.focus();
    }
    const label = button.dataset.label || (button.dataset.label = button.textContent);
    button.textContent = "Copied";
    $("announcer").textContent = "Copied";
    clearTimeout(copy.timer);
    copy.timer = setTimeout(() => {
      for (const done of document.querySelectorAll("[data-label]")) done.textContent = done.dataset.label;
      $("announcer").textContent = "";
    }, 1400);
  }

  $("copy-plain").addEventListener("click", (event) => copy(event.currentTarget, () => plain.value));
  $("copy-cipher").addEventListener("click", (event) => copy(event.currentTarget, () => cipher.value));
  $("copy-link").addEventListener("click", (event) =>
    copy(event.currentTarget, () => {
      // A sealed message keeps its rings inside the encryption, so the link does not name them.
      const rings = isSealed(state.bytes) ? [] : state.rings;
      return location.href.split("#")[0] + writeLink(rings, state.format, state.bytes);
    })
  );

  $("paste").addEventListener("click", async () => {
    try {
      cipher.value = await navigator.clipboard.readText();
    } catch {
      cipher.focus(); // not allowed to look at the clipboard: the person can paste by hand
      return;
    }
    receive(cipher.value);
  });

  $("clear").addEventListener("click", () => {
    plain.value = "";
    cipher.value = "";
    state.from = "plain";
    state.keyChosen = false;
    forgetLink();
    update();
    plain.focus();
  });

  /* ── Rings ───────────────────────────────────────────────────── */

  function setRings(rings) {
    state.rings = rings.map(withId);
    showRings();
  }

  /** After the rings change: a sealed message has its own rings, so write it anew. */
  function changedRings() {
    if (state.from === "cipher" && state.scrambled === null && plain.value) state.from = "plain";
    update();
  }

  function piece(id) {
    return $(id).content.firstElementChild.cloneNode(true);
  }

  function showRings() {
    const cards = state.rings.map((ring, index) => {
      const card = piece("ring-template");
      const { name } = RINGS[ring.type];
      card.dataset.id = ring.id;
      card.querySelector(".ring-name").textContent = name;

      for (const button of card.querySelectorAll("[data-move]")) {
        const step = Number(button.dataset.move);
        button.hidden = state.rings.length < 2;
        button.disabled = !state.rings[index + step];
        button.setAttribute("aria-label", `Move ${name} ${step < 0 ? "earlier" : "later"}`);
        button.addEventListener("click", () => {
          state.rings.splice(index + step, 0, ...state.rings.splice(index, 1));
          showRings();
          $("rings").children[index + step].querySelector(`[data-move="${step}"]:enabled, [data-move]:enabled`)?.focus();
          changedRings();
        });
      }

      const remove = card.querySelector("[data-remove]");
      remove.setAttribute("aria-label", `Remove ${name}`);
      remove.addEventListener("click", () => {
        state.rings.splice(index, 1);
        showRings();
        $("add-ring").focus();
        changedRings();
      });

      card.append(control(ring, name));
      return card;
    });
    $("rings").replaceChildren(...cards);
    $("rings").hidden = !cards.length;
    $("add-ring").hidden = state.rings.length >= MAX_RINGS;
  }

  function choose(ring, changes) {
    Object.assign(ring, changes);
    state.keyChosen = true;
    changedRings();
  }

  /** The input that sets a ring's key: a number, a word, the Enigma's settings, or nothing. */
  function control(ring, name) {
    const { min, max } = RINGS[ring.type];

    if (max) {
      const box = piece("control-number");
      const input = box.querySelector("input");
      Object.assign(input, { min, max, value: ring.key });
      input.setAttribute("aria-label", ring.type === "rail" ? `Number of rails, ${min} to ${max}` : `Shift key, ${min} to ${max}`);
      input.addEventListener("input", () => {
        const key = Number(input.value);
        if (Number.isInteger(key) && key >= min && key <= max) choose(ring, { key });
      });
      input.addEventListener("blur", () => (input.value = ring.key));
      for (const button of box.querySelectorAll("[data-step]")) {
        const step = Number(button.dataset.step);
        button.setAttribute("aria-label", step < 0 ? "One less" : "One more");
        button.addEventListener("click", () => {
          const count = max - min + 1;
          input.value = min + ((ring.key - min + step + count) % count);
          choose(ring, { key: Number(input.value) });
        });
      }
      return box;
    }

    if (ring.type === "enigma") {
      const box = piece("control-enigma");
      const selects = [...box.querySelectorAll("select")];
      selects.forEach((select, slot) => {
        select.append(...Object.keys(ROTORS).map((rotor) => new Option(rotor, rotor)));
        select.value = ring.rotors[slot];
        select.addEventListener("change", () => {
          // Each rotor exists once: picking one that is in use swaps the two.
          const rotors = ring.rotors.slice();
          const taken = rotors.indexOf(select.value);
          if (taken >= 0) rotors[taken] = rotors[slot];
          rotors[slot] = select.value;
          selects.forEach((other, i) => (other.value = rotors[i]));
          choose(ring, { rotors });
        });
      });
      const start = box.querySelector("[data-start]");
      const plugs = box.querySelector("[data-plugs]");
      start.value = ring.start;
      plugs.value = ring.plugs;
      start.addEventListener("input", () => choose(ring, { start: (lettersOnly(start.value) + "AAA").slice(0, 3) }));
      start.addEventListener("blur", () => (start.value = ring.start));
      plugs.addEventListener("input", () => choose(ring, { plugs: plugs.value }));
      return box;
    }

    if (ring.key === undefined) return piece("control-none");

    const input = piece("control-word");
    input.value = ring.key;
    input.setAttribute("aria-label", `Secret word for ${name}`);
    input.addEventListener("input", () => choose(ring, { key: input.value }));
    return input;
  }

  /** Put keys that changed elsewhere (the wheel, the key finder) into the cards. */
  function showKeys() {
    for (const ring of state.rings) {
      const input = document.querySelector(`.ring[data-id="${ring.id}"] input`);
      if (ring.key !== undefined && input.value !== String(ring.key)) input.value = ring.key;
    }
  }

  $("add-ring").addEventListener("click", () => {
    $("ring-dialog").showModal();
    for (const choice of $("ring-choices").children) {
      const example = { type: choice.dataset.type, key: { shift: 5, rail: 5 }[choice.dataset.type] ?? "LANTERN" };
      drawStill(choice.querySelector("canvas"), choice.dataset.type === "enigma" ? RINGS.enigma.blank() : example, 128);
    }
  });

  $("ring-choices").append(
    ...Object.entries(RINGS).map(([type, { name, about }]) => {
      const choice = document.createElement("button");
      const title = document.createElement("strong");
      const text = document.createElement("span");
      choice.type = "button";
      choice.className = "ring-choice";
      choice.dataset.type = type;
      title.textContent = name;
      text.textContent = about;
      choice.append(document.createElement("canvas"), title, text);
      choice.addEventListener("click", () => {
        $("ring-dialog").close();
        state.rings.push(withId(RINGS[type].create()));
        showRings();
        changedRings();
        const card = $("rings").lastElementChild;
        const input = card.querySelector("input");
        (input || card.querySelector("[data-remove]")).focus();
        input?.select();
      });
      return choice;
    })
  );

  for (const button of document.querySelectorAll("[data-close]")) {
    button.addEventListener("click", () => button.closest("dialog").close());
  }
  for (const dialog of document.querySelectorAll("dialog")) {
    dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  }

  /* ── Passphrase ──────────────────────────────────────────────── */

  let typing = 0;

  passphrase.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(applyPassphrase, 300);
  });

  /** Take over what is in the passphrase field. Returns false when that is nothing new. */
  function applyPassphrase() {
    clearTimeout(typing);
    const words = passphrase.value.trim() ? passphrase.value : "";
    if (words === state.passphrase) return false;
    state.passphrase = words;
    // Typing a passphrase after reading an unlocked message means: lock it now.
    if (state.from === "cipher" && state.scrambled !== null) state.from = "plain";
    if (words && state.format === "letters") setFormat("base64");
    update().then(showPlain);
    return true;
  }

  function showPassphrase(visible) {
    passphrase.type = visible ? "text" : "password";
    $("show-passphrase").textContent = visible ? "Hide" : "Show";
  }

  $("show-passphrase").addEventListener("click", () => showPassphrase(passphrase.type === "password"));

  $("invent-passphrase").addEventListener("click", () => {
    passphrase.value = inventPassphrase();
    showPassphrase(true);
    applyPassphrase();
  });

  function passphraseHelp() {
    const words = state.passphrase.trim();
    if (!canSeal()) return "Passphrases need a secure page. Open this site over https to use one.";
    if (!words) return "Rings are puzzles that others can solve. A passphrase makes the message truly private.";
    if (words.length < 12) return "Locked with AES-256, but a short passphrase can be guessed. Four or more words is better.";
    return "Locked with AES-256. Share the passphrase in person or by phone, not in the same chat.";
  }

  for (const id of ["passphrase", "invent-passphrase"]) $(id).disabled = !canSeal();

  /* ── Formats ─────────────────────────────────────────────────── */

  const FORMAT_HELP = {
    letters: "Only the letters change. Spaces and punctuation stay visible.",
    hex: "What the original Chat Cipher wrote. Its old messages open here too.",
    base64: "The shortest way to send a locked message.",
    numbers: "Groups of five digits, like a numbers station.",
    emoji: "One emoji for every byte.",
    hidden: "The message travels unseen inside an ordinary sentence.",
  };

  function setFormat(format) {
    state.format = format;
    document.querySelector(`[name="format"][value="${format}"]`).checked = true;
    $("cover-field").hidden = format !== "hidden";
    $("format-help").textContent = FORMAT_HELP[format];
  }

  $("formats").addEventListener("change", (event) => {
    if (event.target.name !== "format") return;
    setFormat(event.target.value);
    if (state.from === "plain") update();
    else rewrite();
  });

  cover.addEventListener("input", rewrite);

  /* ── Starting points ─────────────────────────────────────────── */

  const PRESETS = {
    original: { rings: ["shift"], format: "hex" },
    private: { rings: [], format: "base64", sealed: true },
    enigma: { rings: ["enigma"], format: "letters" },
    emoji: { rings: ["vigenere"], format: "emoji" },
    hidden: { rings: [], format: "hidden", sealed: true },
  };

  function matches({ rings, format, sealed }) {
    return format === state.format && Boolean(sealed) === Boolean(state.passphrase) && String(rings) === String(state.rings.map((ring) => ring.type));
  }

  function usePreset({ rings, format, sealed }) {
    if (sealed && !canSeal()) return;
    // Keep the key when the ring is already there, so nothing is lost by looking around.
    setRings(rings.map((type) => state.rings.find((ring) => ring.type === type) || RINGS[type].create()));
    if (sealed && !passphrase.value.trim()) {
      passphrase.value = inventPassphrase();
      showPassphrase(true);
    }
    if (!sealed) passphrase.value = "";
    if (plain.value) state.from = "plain";
    state.keyChosen = false;
    setFormat(format);
    if (!applyPassphrase()) update();
  }

  for (const button of document.querySelectorAll("[data-preset]")) {
    button.addEventListener("click", () => usePreset(PRESETS[button.dataset.preset]));
  }

  /* ── Start ───────────────────────────────────────────────────── */

  function start() {
    const link = readLink(location.hash);
    if (link) loadLink(link);
    else update();
  }

  cover.value = COVER;
  setFormat(state.format);
  showRings();
  start();
  addEventListener("hashchange", start);
})();
