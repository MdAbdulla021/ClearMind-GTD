import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createEmptyGtdStore } from '../data/seedData.ts';
import {
  appendDictatedText,
  buildDefaultVoiceNoteTitle,
  collectReferencedVoiceNoteIds,
  formatBytesCompact,
  formatVoiceDuration,
  mergeRecognitionResults,
  splitMindSweepSpeech,
} from './voiceLogic.ts';

describe('voiceLogic helpers', () => {
  it('formats durations and byte counts cleanly', () => {
    assert.equal(formatVoiceDuration(0), '0:00');
    assert.equal(formatVoiceDuration(9), '0:09');
    assert.equal(formatVoiceDuration(74), '1:14');
    assert.equal(formatBytesCompact(0), '0 KB');
    assert.equal(formatBytesCompact(5120), '5 KB');
    assert.equal(formatBytesCompact(1.5 * 1024 * 1024), '1.5 MB');
  });

  it('appends dictated text cleanly with spaces or newlines', () => {
    assert.equal(appendDictatedText('', 'Call dentist'), 'Call dentist');
    assert.equal(appendDictatedText('Call', 'dentist'), 'Call dentist');
    assert.equal(appendDictatedText('Call ', 'dentist'), 'Call dentist');
    assert.equal(
      appendDictatedText('First line  ', 'Second line', 'newline'),
      'First line\nSecond line'
    );
  });

  it('splits spoken mind-sweep phrases on keywords and newlines', () => {
    const items = splitMindSweepSpeech(
      'Buy printer ink next item Call Maya about budget new line Renew gym membership'
    );
    assert.deepEqual(items, [
      'Buy printer ink',
      'Call Maya about budget',
      'Renew gym membership',
    ]);
  });

  it('builds sensible default titles and collects all referenced voice note IDs', () => {
    assert.equal(buildDefaultVoiceNoteTitle(18), 'Voice note (0:18)');
    assert.equal(
      buildDefaultVoiceNoteTitle(18, 'Check winter tire prices tomorrow'),
      'Check winter tire prices tomorrow'
    );

    const store = createEmptyGtdStore();
    store.inbox.push({
      id: 'inb_1',
      text: 'Voice',
      createdAtISO: '2026-12-18',
      voiceNote: {
        id: 'vn_1',
        durationSec: 10,
        mimeType: 'audio/webm',
        createdAtISO: '2026-12-18',
      },
    });
    store.projects.push({
      id: 'p_1',
      title: 'Proj',
      outcome: 'Done',
      supportNotes: '',
      status: 'active',
      naturalPlan: {
        purpose: '',
        vision: '',
        brainstorm: '',
        organize: '',
        nextActionsDraft: '',
      },
      createdAtISO: '2026-12-18',
      voiceNotes: [
        {
          id: 'vn_2',
          durationSec: 25,
          mimeType: 'audio/webm',
          createdAtISO: '2026-12-18',
        },
      ],
    });
    store.reference.push({
      id: 'ref_1',
      title: 'Ref',
      tag: 'Work',
      content: 'Details',
      updatedAtISO: '2026-12-18',
      voiceNotes: [
        {
          id: 'vn_3',
          durationSec: 8,
          mimeType: 'audio/mp4',
          createdAtISO: '2026-12-18',
        },
      ],
    });

    const ids = collectReferencedVoiceNoteIds(store);
    assert.deepEqual(Array.from(ids).sort(), ['vn_1', 'vn_2', 'vn_3']);
  });

  it('deduplicates Android cumulative SpeechRecognition final segments', () => {
    const res = mergeRecognitionResults([
      { isFinal: true, transcript: 'Call' },
      { isFinal: true, transcript: 'Call the' },
      { isFinal: true, transcript: 'Call the mechanic' },
      { isFinal: true, transcript: 'Call the mechanic' },
      { isFinal: true, transcript: 'tomorrow morning' },
      { isFinal: false, transcript: 'at nine' },
    ]);
    assert.equal(res.finalText, 'Call the mechanic tomorrow morning');
    assert.equal(res.interimText, 'at nine');
  });
});
