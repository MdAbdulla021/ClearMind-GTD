export type ShareKind = 'app' | 'inbox-zero' | 'weekly-review';

export interface ShareStats {
  completedActions?: number;
  activeProjects?: number;
  reviewStepsCompleted?: number;
  totalReviewSteps?: number;
  hideActivityStats?: boolean;
}

export interface ShareContent {
  kind: ShareKind;
  headline: string;
  subtitle: string;
  shareText: string;
  url: string;
}

const DEFAULT_PUBLIC_URL = 'https://clearmind-gtd.ai.studio/';

export function resolvePublicShareUrl(origin?: string): string {
  const candidate =
    origin ??
    (typeof window !== 'undefined' ? window.location.origin : DEFAULT_PUBLIC_URL);
  if (
    !candidate ||
    /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(candidate)
  ) {
    return DEFAULT_PUBLIC_URL;
  }
  return candidate.endsWith('/') ? candidate : `${candidate}/`;
}

export function buildShareContent(
  kind: ShareKind,
  stats: ShareStats = {},
  shareUrl: string = resolvePublicShareUrl()
): ShareContent {
  const completed = Math.max(0, stats.completedActions ?? 0);
  const projects = Math.max(0, stats.activeProjects ?? 0);

  if (kind === 'inbox-zero') {
    return {
      kind,
      headline: 'Inbox Zero Reached',
      subtitle: 'Every open loop captured, clarified, and organized.',
      shareText: `Just hit Inbox Zero in ClearMind GTD${
        completed > 0 ? ` (${completed} actions completed)` : ''
      } — free, open-source Getting Things Done workspace with voice capture & offline sync.`,
      url: shareUrl,
    };
  }

  if (kind === 'weekly-review') {
    return {
      kind,
      headline: 'Weekly Review Complete',
      subtitle: 'Clean, Clear, Current & Complete for the week ahead.',
      shareText: `Wrapped up my GTD Weekly Review in ClearMind GTD${
        projects > 0 ? ` across ${projects} active projects` : ''
      } — calm, open-source, offline-first productivity.`,
      url: shareUrl,
    };
  }

  return {
    kind,
    headline: 'ClearMind GTD',
    subtitle: 'Capture by voice. Clarify fast. Act with calm.',
    shareText:
      'Check out ClearMind GTD — a free, open-source Getting Things Done workspace with voice capture, 2-minute Clarify Wizard, and offline PWA sync.',
    url: shareUrl,
  };
}

export function buildSocialIntentUrls(content: ShareContent): {
  x: string;
  linkedin: string;
  whatsapp: string;
  reddit: string;
} {
  const encodedUrl = encodeURIComponent(content.url);
  const encodedText = encodeURIComponent(content.shareText);
  const encodedCombined = encodeURIComponent(`${content.shareText} ${content.url}`);
  const rawTitle =
    content.headline === 'ClearMind GTD'
      ? 'ClearMind GTD — Free, Open-Source Voice & Offline GTD Workspace'
      : `${content.headline} — ClearMind GTD (Open-Source GTD Workspace)`;
  const encodedTitle = encodeURIComponent(rawTitle);

  return {
    x: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
    whatsapp: `https://wa.me/?text=${encodedCombined}`,
    reddit: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function renderMilestoneCardPng(
  content: ShareContent,
  stats: ShareStats = {}
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 630;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // OLED pure black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 1200, 630);

  // Subtle architectural grid lines
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 1;
  for (let x = 0; x <= 1200; x += 60) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 630);
    ctx.stroke();
  }
  for (let y = 0; y <= 630; y += 60) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1200, y);
    ctx.stroke();
  }

  // Subtle top-right radial glow
  const accentHex =
    content.kind === 'app' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(52, 211, 153, 0.14)';
  const glow = ctx.createRadialGradient(960, 140, 20, 960, 140, 440);
  glow.addColorStop(0, accentHex);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 630);

  // Main outer surface card
  drawRoundedRect(ctx, 72, 68, 1056, 494, 28);
  ctx.fillStyle = '#0D0D0D';
  ctx.fill();
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Top brand line
  ctx.fillStyle = '#A3A3A3';
  ctx.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('CLEARMIND GTD  ·  OPEN SOURCE  ·  OFFLINE PWA', 124, 138);

  // Headline
  const accentColor = content.kind === 'app' ? '#38BDF8' : '#34D399';
  ctx.fillStyle = accentColor;
  ctx.font = '700 58px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(content.headline, 124, 232);

  // Subtitle
  ctx.fillStyle = '#F5F5F5';
  ctx.font = '400 28px "DM Sans", system-ui, sans-serif';
  ctx.fillText(content.subtitle, 124, 290);

  // Stats row (omitted pre-login on public landing page so no placeholder 0s appear)
  const statBoxes: Array<{ label: string; value: string }> = stats.hideActivityStats
    ? [
        { label: 'VOICE CAPTURE', value: 'READY' },
        { label: 'OFFLINE PWA', value: 'SYNC' },
        { label: 'WORKFLOW', value: 'GTD 5-STEP' },
      ]
    : [
        {
          label: 'ACTIONS COMPLETED',
          value: String(Math.max(0, stats.completedActions ?? 0)),
        },
        {
          label: 'ACTIVE PROJECTS',
          value: String(Math.max(0, stats.activeProjects ?? 0)),
        },
        {
          label: 'STATUS',
          value:
            content.kind === 'inbox-zero'
              ? 'INBOX ZERO'
              : content.kind === 'weekly-review'
              ? 'REVIEWED'
              : 'CALM FOCUS',
        },
      ];

  statBoxes.forEach((item, idx) => {
    const bx = 124 + idx * 326;
    const by = 348;
    drawRoundedRect(ctx, bx, by, 300, 112, 16);
    ctx.fillStyle = '#000000';
    ctx.fill();
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#A3A3A3';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(item.label, bx + 22, by + 38);

    ctx.fillStyle = idx === 2 ? accentColor : '#F5F5F5';
    ctx.font = '700 32px "JetBrains Mono", monospace';
    ctx.fillText(item.value, bx + 22, by + 84);
  });

  // Footer URL
  const displayUrl = content.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
  ctx.fillStyle = '#A3A3A3';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText(displayUrl, 124, 518);

  ctx.fillStyle = '#38BDF8';
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif';
  ctx.fillText('1. Capture  →  2. Clarify  →  3. Organize  →  4. Reflect  →  5. Engage', 460, 518);

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
