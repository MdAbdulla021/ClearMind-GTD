import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGmailComposeUrl,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsUrl,
  buildTelHref,
  isPhysicalLocation,
  parseGoogleDriveLink,
  parseGoogleMapsShareOrText,
} from './googleLinks.ts';

test('buildGoogleMapsUrl and Directions build encoded URLs', () => {
  assert.equal(
    buildGoogleMapsUrl('Hardware Store'),
    'https://www.google.com/maps/search/?api=1&query=Hardware%20Store'
  );
  assert.equal(
    buildGoogleMapsDirectionsUrl('Trader Joes Main St'),
    'https://www.google.com/maps/dir/?api=1&destination=Trader%20Joes%20Main%20St'
  );
});

test('parseGoogleMapsShareOrText detects Google Maps URLs and extracts place names', () => {
  const fromPlace = parseGoogleMapsShareOrText(
    'Meet at https://www.google.com/maps/place/Central+Market/@30.3,-97.7,15z'
  );
  assert.equal(fromPlace.isMapsLink, true);
  assert.equal(fromPlace.placeName, 'Central Market');

  const fromQuery = parseGoogleMapsShareOrText(
    'https://maps.google.com/?q=Austin+Public+Library'
  );
  assert.equal(fromQuery.isMapsLink, true);
  assert.equal(fromQuery.placeName, 'Austin Public Library');

  const nonMaps = parseGoogleMapsShareOrText('https://example.com/docs');
  assert.equal(nonMaps.isMapsLink, false);
});

test('buildTelHref formats clean tel links and rejects non-phone strings', () => {
  assert.equal(buildTelHref('(555) 234-8910'), 'tel:5552348910');
  assert.equal(buildTelHref('+1 415 555 0199'), 'tel:+14155550199');
  assert.equal(buildTelHref('no number'), null);
});

test('buildGmailComposeUrl creates pre-filled Gmail compose URLs', () => {
  const url = buildGmailComposeUrl({
    to: 'maya@example.com',
    subject: 'Follow up: Q2 Deck',
    body: 'Checking in on the draft.',
  });
  assert.ok(url.startsWith('https://mail.google.com/mail/?'));
  assert.ok(url.includes('view=cm'));
  assert.ok(url.includes('to=maya%40example.com'));
  assert.ok(url.includes('su=Follow+up%3A+Q2+Deck'));
});

test('parseGoogleDriveLink classifies Docs, Sheets, Slides, Drive, and general URLs', () => {
  const doc = parseGoogleDriveLink('https://docs.google.com/document/d/abc/edit');
  assert.equal(doc?.kind, 'docs');
  assert.equal(doc?.title, 'Google Doc');

  const sheet = parseGoogleDriveLink(
    'https://docs.google.com/spreadsheets/d/xyz/edit',
    'Budget 2026'
  );
  assert.equal(sheet?.kind, 'sheets');
  assert.equal(sheet?.title, 'Budget 2026');

  const drive = parseGoogleDriveLink('https://drive.google.com/file/d/123/view');
  assert.equal(drive?.kind, 'drive');

  assert.equal(parseGoogleDriveLink('javascript:alert(1)'), null);
});

test('isPhysicalLocation distinguishes physical places from virtual meetings and rooms', () => {
  assert.equal(isPhysicalLocation('Main St Plaza'), true);
  assert.equal(isPhysicalLocation('123 Maple Ave, Austin'), true);
  assert.equal(isPhysicalLocation('Room 4B / Meet'), false);
  assert.equal(isPhysicalLocation('Zoom'), false);
  assert.equal(isPhysicalLocation('https://meet.google.com/abc-defg-hij'), false);
  assert.equal(isPhysicalLocation('   '), false);
});
