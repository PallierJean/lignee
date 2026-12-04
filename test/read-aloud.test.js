import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { speakable, pieces, listen, stopListening, listening, canListen, onListenChange, linuxChrome } from '../js/services/read-aloud.js';

/** A browser voice engine that keeps what it is asked to say. */
function fakeSynth(voices) {
  const said = [];
  const synth = {
    said,
    getVoices: () => voices,
    speak: (u) => said.push(u),
    cancel() {
      const left = said.splice(0);
      for (const u of left) if (u.onerror) u.onerror({ error: 'canceled' });
    },
  };
  globalThis.speechSynthesis = synth;
  globalThis.SpeechSynthesisUtterance = function Utterance(text) { this.text = text; };
  return synth;
}

const LOCAL_FR = { name: 'French (France)', lang: 'fr-FR', localService: true };
const ONLINE_FR = { name: 'Google français', lang: 'fr-FR', localService: false };

describe('lecture à voix haute', () => {
  let changes;
  beforeEach(() => {
    changes = 0;
    onListenChange(() => { changes += 1; });
  });
  afterEach(() => {
    stopListening();
    delete globalThis.speechSynthesis;
    delete globalThis.SpeechSynthesisUtterance;
  });

  test('texte prononçable : pas de symboles lus lettre à lettre ni de points de doute', () => {
    assert.equal(speakable('Acte n°197 : ° 1926 (?) à Manosque  † 2018'), 'Acte numéro 197 : 1926 à Manosque 2018');
  });

  test('morceaux courts, coupés entre les phrases', () => {
    const text = 'Une phrase courte. ' + 'Une phrase bien plus longue, avec des virgules, '.repeat(8) + 'fin. Dernière.';
    const out = pieces(text, 120);
    assert.ok(out.every((p) => p.length <= 120), out.join('|'));
    assert.equal(out.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '), 'rien de perdu');
    assert.deepEqual(pieces('Un. Deux. Trois.', 100), ['Un. Deux. Trois.'], 'regroupées tant que ça tient');
  });

  test('une voix installée seulement : jamais une voix en ligne', async () => {
    assert.equal(canListen(), false, 'navigateur sans synthèse vocale');
    fakeSynth([ONLINE_FR]);
    assert.equal(await listen('rec:a', 'Bonjour.'), false);
    assert.equal(listening(), '');
  });

  test('les voix chargées après coup sont attendues', async () => {
    const voices = [];
    const synth = fakeSynth(voices);
    let changed;
    synth.addEventListener = (type, fn) => { changed = fn; };
    synth.removeEventListener = () => {};
    const said = listen('rec:a', 'Bonjour.');
    voices.push(LOCAL_FR);
    changed();
    assert.equal(await said, true);
    assert.equal(synth.said[0].voice, LOCAL_FR);
  });

  test('Chrome sous Linux reconnu, pour expliquer l’absence de voix', () => {
    const ua = (s) => Object.defineProperty(globalThis, 'navigator', { value: { userAgent: s }, configurable: true });
    const before = globalThis.navigator;
    try {
      ua('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/158.0 Safari/537.36');
      assert.equal(linuxChrome(), true);
      ua('Mozilla/5.0 (Linux; Android 15; SM-S721B) AppleWebKit/537.36 Chrome/158.0 Mobile Safari/537.36');
      assert.equal(linuxChrome(), false, 'Android voit ses voix');
      ua('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0');
      assert.equal(linuxChrome(), false);
    } finally {
      Object.defineProperty(globalThis, 'navigator', { value: before, configurable: true });
    }
  });

  test('lit, suit la fin, s’arrête ; une autre lecture remplace la première', async () => {
    const synth = fakeSynth([ONLINE_FR, LOCAL_FR]);
    assert.equal(await listen('rec:a', 'Première phrase. Deuxième phrase.', 'fr'), true);
    assert.equal(listening(), 'rec:a');
    assert.equal(synth.said[0].voice, LOCAL_FR);
    assert.equal(synth.said[0].lang, 'fr-FR');
    assert.ok(changes >= 1);
    await listen('src:b', 'Autre texte.');
    assert.equal(listening(), 'src:b', 'la première, annulée, ne termine pas la seconde');
    synth.said.at(-1).onend();
    assert.equal(listening(), '', 'fini');
    await listen('rec:a', 'Encore.');
    stopListening();
    assert.equal(listening(), '');
    assert.equal(synth.said.length, 0, 'tout est annulé');
  });
});
