import type { DriveLinkRef } from '../types/gtd';

export const DEFAULT_FREQUENT_PLACES = ['Home', 'Office', 'Grocery', 'Pharmacy'];
const PLACES_STORAGE_PREFIX = 'clearmind_frequent_places_v1';

export function buildGoogleMapsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    query.trim()
  )}`;
}

export function buildGoogleMapsDirectionsUrl(destination: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    destination.trim()
  )}`;
}

const VIRTUAL_LOCATION_PATTERN =
  /\b(zoom|google meet|meet\.google|meet|teams|webex|facetime|skype|discord|huddle|virtual|online|remote|phone|call|video call)\b|^https?:\/\//i;
const INTERNAL_ROOM_ONLY_PATTERN =
  /^(room|conf(?:erence)?\s*room|desk|floor|booth)\s+[a-z0-9-]+$/i;

/**
 * Returns true when an event location likely identifies a real-world physical
 * place where Maps directions make sense, filtering out virtual links/rooms.
 */
export function isPhysicalLocation(location?: string): boolean {
  const trimmed = (location || '').trim();
  if (!trimmed) return false;
  if (VIRTUAL_LOCATION_PATTERN.test(trimmed)) return false;
  const segments = trimmed
    .split(/[/|·•]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (
    segments.length > 0 &&
    segments.every(
      (seg) => VIRTUAL_LOCATION_PATTERN.test(seg) || INTERNAL_ROOM_ONLY_PATTERN.test(seg)
    )
  ) {
    return false;
  }
  return !INTERNAL_ROOM_ONLY_PATTERN.test(trimmed);
}

export function parseGoogleMapsShareOrText(input: string): {
  isMapsLink: boolean;
  placeName?: string;
  url?: string;
} {
  const trimmed = input.trim();
  if (!trimmed) return { isMapsLink: false };

  let rawUrl: string;
  if (/^https?:\/\//i.test(trimmed) && !/\shttps?:\/\//i.test(trimmed)) {
    rawUrl = trimmed.replace(/\s+/g, '+');
  } else {
    const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
    if (!urlMatch) return { isMapsLink: false };
    rawUrl = urlMatch[0];
  }
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    const isGoogleMapsHost =
      host === 'maps.app.goo.gl' ||
      host === 'goo.gl' ||
      host.includes('google.') && parsed.pathname.startsWith('/maps') ||
      host === 'maps.google.com';

    if (!isGoogleMapsHost) {
      return { isMapsLink: false, url: rawUrl };
    }

    const queryParam =
      parsed.searchParams.get('q') ||
      parsed.searchParams.get('query') ||
      parsed.searchParams.get('destination');

    if (queryParam?.trim()) {
      return {
        isMapsLink: true,
        placeName: queryParam.trim(),
        url: rawUrl,
      };
    }

    const placeSegment = parsed.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeSegment?.[1]) {
      return {
        isMapsLink: true,
        placeName: decodeURIComponent(placeSegment[1].replace(/\+/g, ' ')).trim(),
        url: rawUrl,
      };
    }

    return {
      isMapsLink: true,
      url: rawUrl,
    };
  } catch {
    return { isMapsLink: false };
  }
}

export function buildTelHref(phoneNumber?: string): string | null {
  if (!phoneNumber) return null;
  const trimmed = phoneNumber.trim();
  if (!trimmed) return null;
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 3) return null;
  return `tel:${hasLeadingPlus ? '+' : ''}${digits}`;
}

export function buildGmailComposeUrl(params: {
  to?: string;
  subject: string;
  body?: string;
}): string {
  const url = new URL('https://mail.google.com/mail/');
  url.searchParams.set('view', 'cm');
  url.searchParams.set('fs', '1');
  if (params.to && params.to.includes('@')) {
    url.searchParams.set('to', params.to.trim());
  }
  url.searchParams.set('su', params.subject.trim());
  if (params.body?.trim()) {
    url.searchParams.set('body', params.body.trim());
  }
  return url.toString();
}

export function parseGoogleDriveLink(
  rawUrl: string,
  customTitle?: string
): DriveLinkRef | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const normalized = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    let kind: DriveLinkRef['kind'] = 'link';
    let defaultTitle = parsed.hostname.replace(/^www\./, '');

    if (host === 'docs.google.com') {
      if (path.includes('/spreadsheets')) {
        kind = 'sheets';
        defaultTitle = 'Google Sheet';
      } else if (path.includes('/presentation')) {
        kind = 'slides';
        defaultTitle = 'Google Slides';
      } else {
        kind = 'docs';
        defaultTitle = 'Google Doc';
      }
    } else if (host === 'drive.google.com') {
      kind = 'drive';
      defaultTitle = 'Google Drive File';
    }

    return {
      id: `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: customTitle?.trim() || defaultTitle,
      url: parsed.toString(),
      kind,
    };
  } catch {
    return null;
  }
}

export function loadFrequentPlaces(uid?: string): string[] {
  if (typeof localStorage === 'undefined' || !uid) {
    return [...DEFAULT_FREQUENT_PLACES];
  }
  try {
    const raw = localStorage.getItem(`${PLACES_STORAGE_PREFIX}_${uid}`);
    if (!raw) return [...DEFAULT_FREQUENT_PLACES];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_FREQUENT_PLACES];
    const cleaned = Array.from(
      new Set(
        parsed
          .map((p) => String(p || '').trim())
          .filter(Boolean)
          .slice(0, 12)
      )
    );
    return cleaned.length > 0 ? cleaned : [...DEFAULT_FREQUENT_PLACES];
  } catch {
    return [...DEFAULT_FREQUENT_PLACES];
  }
}

export function saveFrequentPlaces(
  uid: string | undefined,
  places: string[]
): string[] {
  const cleaned = Array.from(
    new Set(
      places
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 12)
    )
  );
  if (typeof localStorage !== 'undefined' && uid) {
    try {
      localStorage.setItem(
        `${PLACES_STORAGE_PREFIX}_${uid}`,
        JSON.stringify(cleaned)
      );
    } catch {
      // Ignore storage errors cleanly
    }
  }
  return cleaned;
}
