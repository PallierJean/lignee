/**
 * voice.js with stand-ins: a fake Python (a shell script playing faster-whisper's worker) and a
 * fake Ollama (an HTTP server). The settings are read when voice.js loads: set before importing it.
 */
import assert from 'node:assert/strict';
import { test, describe, before, after } from 'node:test';
import { mkdtemp, writeFile, chmod, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import http from 'node:http';
import path from 'node:path';

let dir;
let ollama;
const chats = [];
let voice;

before(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'lignee-voice-engines-'));
  // Fake Python: "-c import faster_whisper" succeeds; as the worker, answers each request
  const py = path.join(dir, 'python');
  await writeFile(py, `#!/bin/sh
if [ "$1" = "-c" ]; then exit 0; fi
echo '{"ready": true}'
case "$1" in
  *piper-worker.py)
    while read -r line; do
      case "$line" in
        *casse*) echo '{"error": "bad text"}' ;;
        *) out=$(printf '%s' "$line" | sed 's/.*"out": *"\\([^"]*\\)".*/\\1/'); printf 'RIFFlu' > "$out"; echo '{"ok": true}' ;;
      esac
    done
    exit 0 ;;
esac
while read -r line; do
  case "$line" in
    *casse*) echo '{"error": "bad audio"}' ;;
    *) echo '{"text": " Ouvre la fiche de Jean "}' ;;
  esac
done
`);
  await chmod(py, 0o755);
  ollama = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] }));
      const chat = JSON.parse(body);
      chats.push(chat);
      // The act's schema lists people: an act read; otherwise a voice command
      if (chat.format && chat.format.properties && chat.format.properties.people) {
        return res.end(JSON.stringify({ message: { content: '{"kind":"burial","date":"3 floréal an XII","people":[{"role":"subject","given":"Jean","surname":"Bertrand","age":"60 ans"}]}' } }));
      }
      res.end(JSON.stringify({ message: { content: '{"action":"open","who":"Jean","relation":"","person":{}}' } }));
    });
  });
  await new Promise((r) => ollama.listen(0, '127.0.0.1', r));
  process.env.LIGNEE_WHISPER = py;
  process.env.LIGNEE_PIPER_VOICE = path.join(dir, 'fr_FR-test.onnx');
  await writeFile(process.env.LIGNEE_PIPER_VOICE, 'voix');
  process.env.LIGNEE_OLLAMA = `http://127.0.0.1:${ollama.address().port}/`;
  voice = await import('../voice.js');
});

after(async () => {
  voice.stopVoice();
  ollama.close();
  await rm(dir, { recursive: true, force: true });
});

describe('voix : moteurs de l’ordinateur', () => {
  test('état, écoute (texte nettoyé, erreur de Whisper), compréhension par Ollama, lecture d’un acte, préchauffage', async () => {
    assert.deepEqual(await voice.voiceStatus(), { listen: true, understand: true, speak: true, whisper: 'small', llm: 'qwen2.5:7b', piper: 'fr_FR-test' });
    assert.equal((await voice.speak('Née le 11 novembre 1926.')).toString(), 'RIFFlu', 'Piper : un enregistrement');
    await assert.rejects(voice.speak('casse'), /piper : bad text/);
    assert.equal((await voice.speak('Encore.')).toString(), 'RIFFlu', 'Piper continue après une erreur');
    assert.deepEqual(await voice.transcribe(Buffer.from('RIFF....WAVE'), { lang: 'fr', hint: 'Maury' }), { text: 'Ouvre la fiche de Jean' });
    await assert.rejects(voice.transcribe(Buffer.from('RIFF....WAVE'), { hint: 'casse' }), /whisper : bad audio/);
    assert.deepEqual((await voice.transcribe(Buffer.from('RIFF....WAVE'))).text, 'Ouvre la fiche de Jean', 'le programme continue après une erreur');

    const { command } = await voice.understand('ouvre Jean');
    assert.equal(command.action, 'open');
    assert.equal(command.who, 'Jean');
    const chat = chats.at(-1);
    assert.equal(chat.model, 'qwen2.5:7b');
    assert.equal(chat.format.type, 'object', 'réponse contrainte par le schéma');
    assert.equal(chat.messages[1].content, 'ouvre Jean');

    const { act } = await voice.extractAct('Le 3 floréal an XII a été inhumé Jean Bertrand âgé de soixante ans');
    assert.equal(act.kind, 'burial');
    assert.equal(act.people[0].surname, 'Bertrand');
    assert.equal(chats.at(-1).options.num_ctx, 8192, 'place pour la consigne et l’acte');
    assert.match(chats.at(-1).messages[0].content, /French genealogical act/);
    assert.match(chats.at(-1).messages[1].content, /floréal an XII/);

    await voice.warmUp();
    assert.equal(chats.at(-1).options.num_predict, 1, 'la consigne lue d’avance');
  });
});
