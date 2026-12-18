import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildShareContent,
  buildSocialIntentUrls,
  resolvePublicShareUrl,
} from './shareVirality.ts';

describe('shareVirality helpers', () => {
  it('resolves localhost origins to the canonical public URL and preserves hosted origins', () => {
    assert.equal(
      resolvePublicShareUrl('http://localhost:3000'),
      'https://clearmind-gtd.ai.studio/'
    );
    assert.equal(
      resolvePublicShareUrl('http://127.0.0.1:3000'),
      'https://clearmind-gtd.ai.studio/'
    );
    assert.equal(
      resolvePublicShareUrl('https://my-gtd.example.com'),
      'https://my-gtd.example.com/'
    );
  });

  it('builds milestone-specific share copy for inbox-zero, weekly-review, and app', () => {
    const inboxZero = buildShareContent(
      'inbox-zero',
      { completedActions: 14 },
      'https://clearmind-gtd.ai.studio/'
    );
    assert.equal(inboxZero.headline, 'Inbox Zero Reached');
    assert.match(inboxZero.shareText, /14 actions completed/);

    const review = buildShareContent(
      'weekly-review',
      { activeProjects: 5 },
      'https://clearmind-gtd.ai.studio/'
    );
    assert.equal(review.headline, 'Weekly Review Complete');
    assert.match(review.shareText, /5 active projects/);

    const app = buildShareContent('app', {}, 'https://clearmind-gtd.ai.studio/');
    assert.equal(app.headline, 'ClearMind GTD');
  });

  it('creates valid encoded social intent URLs for X, LinkedIn, WhatsApp, and Reddit', () => {
    const content = buildShareContent(
      'app',
      {},
      'https://clearmind-gtd.ai.studio/'
    );
    const urls = buildSocialIntentUrls(content);
    assert.match(urls.x, /^https:\/\/twitter\.com\/intent\/tweet\?/);
    assert.match(urls.linkedin, /^https:\/\/www\.linkedin\.com\/sharing\/share-offsite\/\?/);
    assert.match(urls.whatsapp, /^https:\/\/wa\.me\/\?/);
    assert.match(urls.reddit, /^https:\/\/www\.reddit\.com\/submit\?/);
    const decodedReddit = decodeURIComponent(urls.reddit);
    assert.equal(decodedReddit.includes('ClearMind GTD — ClearMind GTD'), false);
  });
});
