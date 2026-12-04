/**
 * Reading aloud, for a reader who sees poorly: a record, a source, a translation.
 * - With Lignée's server and Piper installed (voice.js): a natural voice, made on this computer;
 *   the next piece is made while the current one plays, so the reading flows.
 * - Otherwise a voice installed on this device (see localVoice), never an online voice: the names
 *   and dates stay here. The text goes in short pieces: some browsers stop a long utterance.
 */
import { localVoice, voiceEngines } from './voice.js';

const MAX = 220; // characters per piece

let current = ''; // key of what is being read ('' : nothing)
let run = 0;      // number of the reading: a stopped or replaced one leaves at its next step
let audio = null; // Piper: { el, done } of the piece playing
let onChange = () => {};

/** This browser can speak (a voice may still be missing, see listen). */
export const canListen = () => !!((globalThis.speechSynthesis && typeof globalThis.SpeechSynthesisUtterance === 'function')
  || typeof globalThis.Audio === 'function');

/** Key of what is being read, or ''. */
export const listening = () => current;

/** Called when the reading starts or ends: the buttons follow. */
export function onListenChange(fn) {
  onChange = fn;
}

/** A text as it should be heard: no symbols read letter by letter, no doubt marks. */
export function speakable(text) {
  return String(text || '')
    .replace(/\bn°\s*/gi, 'numéro ')
    .replace(/\(\?\)/g, '')
    .replace(/[°†⚭×]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Pieces of at most `max` characters, cut between sentences when possible. */
export function pieces(text, max = MAX) {
  const out = [];
  for (const sentence of text.split(/(?<=[.!?;:])\s+/)) {
    const last = out.length - 1;
    if (last >= 0 && out[last].length + sentence.length + 1 <= max) out[last] += ' ' + sentence;
    else if (sentence.length <= max) out.push(sentence);
    else {
      // A very long sentence: cut at the commas, then at the spaces
      let rest = sentence;
      while (rest.length > max) {
        const cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf(' ', max));
        const at = cut > max / 2 ? cut + 1 : max;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) out.push(rest);
    }
  }
  return out.filter(Boolean);
}

/**
 * The browser's voices. Some list them only a moment after the first call (Chrome, Android):
 * an empty list waits for them, a second and a half at most.
 */
export function voicesReady(wait = 1500) {
  const synth = globalThis.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (synth.removeEventListener) synth.removeEventListener('voiceschanged', done);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(done, wait);
    if (synth.addEventListener) synth.addEventListener('voiceschanged', done);
  });
}

/**
 * Chrome on Linux sees the voices installed (speech-dispatcher) only when started with
 * --enable-speech-dispatcher: otherwise only its online voices, never used here.
 */
export const linuxChrome = () => {
  const ua = String((globalThis.navigator && globalThis.navigator.userAgent) || '');
  return /Linux/.test(ua) && !/Android/.test(ua) && /Chrome\//.test(ua) && !/Firefox\//.test(ua);
};

/**
 * Reads `text` aloud, `key` naming what is read. Resolves to false when this device has no
 * voice for `lang` installed: nothing is said.
 */
export async function listen(key, text, lang = 'fr') {
  const engines = lang === 'fr' && typeof globalThis.Audio === 'function' ? await voiceEngines() : {};
  if (engines.speak === 'server' && (await piperListen(key, text))) return true;
  const synth = globalThis.speechSynthesis;
  if (!synth || typeof globalThis.SpeechSynthesisUtterance !== 'function') return false;
  const voice = localVoice(await voicesReady(), lang);
  if (!voice) return false;
  const parts = pieces(speakable(text));
  if (!parts.length) return true;
  stopPlaying();
  current = ''; // the pieces of the previous reading, cancelled, must not end this one
  synth.cancel();
  current = key;
  parts.forEach((part, i) => {
    const u = new globalThis.SpeechSynthesisUtterance(part);
    u.lang = lang === 'en' ? 'en-GB' : 'fr-FR';
    u.voice = voice;
    u.rate = 0.95; // a little slower than the default: names and dates are heard better
    if (i === parts.length - 1) {
      u.onend = () => {
        if (current === key) {
          current = '';
          onChange();
        }
      };
    }
    u.onerror = (ev) => {
      // Cancelled by another reading or by Stop: that one decides
      if (current === key && ev && ev.error !== 'interrupted' && ev.error !== 'canceled') {
        current = '';
        onChange();
      }
    };
    synth.speak(u);
  });
  onChange();
  return true;
}

/** Piper's recording of `text`, made by Lignée's server. */
async function piperPiece(text) {
  const r = await fetch('api/voice/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error('piper ' + r.status);
  return r.blob();
}

/** Plays a recording; resolves when it ends, fails or is stopped. */
function play(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const el = new globalThis.Audio(url);
    const done = () => {
      if (audio && audio.el === el) audio = null;
      URL.revokeObjectURL(url);
      resolve();
    };
    audio = { el, done };
    el.onended = done;
    el.onerror = done;
    const started = el.play();
    if (started && started.catch) started.catch(done);
  });
}

/** Stops the Piper recording playing, if any. */
function stopPlaying() {
  run += 1;
  if (!audio) return;
  const { el, done } = audio;
  el.pause();
  done();
}

/**
 * Reads with Piper, through Lignée's server. The first piece is one sentence, to start soon;
 * the next ones are longer, made while the current one plays. Resolves to false if the server
 * could not make the first one: the browser's voice takes over.
 */
async function piperListen(key, text) {
  const parts = pieces(speakable(text), 400);
  if (!parts.length) return true;
  const [first, ...rest] = parts[0].length > 160 ? pieces(parts[0], 160).concat(parts.slice(1)) : parts;
  const queue = [first, ...rest];
  if (globalThis.speechSynthesis) globalThis.speechSynthesis.cancel();
  stopPlaying();
  const mine = run;
  let blob;
  try {
    blob = await piperPiece(queue[0]);
  } catch (e) {
    return false;
  }
  if (mine !== run) return true; // another reading began meanwhile
  current = key;
  onChange();
  (async () => {
    for (let i = 0; i < queue.length && mine === run; i += 1) {
      const next = i + 1 < queue.length ? piperPiece(queue[i + 1]) : null;
      if (next) next.catch(() => {});
      await play(blob);
      if (!next || mine !== run) break;
      try {
        blob = await next;
      } catch (e) {
        break;
      }
    }
    if (mine === run && current === key) {
      current = '';
      onChange();
    }
  })();
  return true;
}

/** Stops the reading under way. */
export function stopListening() {
  if (!current) return;
  current = '';
  stopPlaying();
  if (globalThis.speechSynthesis) globalThis.speechSynthesis.cancel();
  onChange();
}
