/**
 * Reading aloud, for a reader who sees poorly: a record, a source, a translation.
 * Only with a voice installed on this device (see localVoice): the names and dates are never
 * sent to an online voice. The text goes in short pieces, a sentence or two each: some browsers
 * stop a long utterance after a few seconds.
 */
import { localVoice } from './voice.js';

const MAX = 220; // characters per piece

let current = ''; // key of what is being read ('' : nothing)
let onChange = () => {};

/** This browser can speak (a voice may still be missing, see listen). */
export const canListen = () => !!(globalThis.speechSynthesis && typeof globalThis.SpeechSynthesisUtterance === 'function');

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
  const synth = globalThis.speechSynthesis;
  if (!canListen()) return false;
  const voice = localVoice(await voicesReady(), lang);
  if (!voice) return false;
  const parts = pieces(speakable(text));
  if (!parts.length) return true;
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

/** Stops the reading under way. */
export function stopListening() {
  if (!current) return;
  current = '';
  if (globalThis.speechSynthesis) globalThis.speechSynthesis.cancel();
  onChange();
}
