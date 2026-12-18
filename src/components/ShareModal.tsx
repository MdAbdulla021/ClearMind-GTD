import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Share2,
  X,
} from 'lucide-react';
import {
  buildShareContent,
  buildSocialIntentUrls,
  renderMilestoneCardPng,
  resolvePublicShareUrl,
  type ShareKind,
  type ShareStats,
} from '../utils/shareVirality';

interface ShareModalProps {
  open: boolean;
  kind: ShareKind;
  stats: ShareStats;
  onClose: () => void;
}

export function ShareModal({ open, kind, stats, onClose }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const shareUrl = useMemo(() => resolvePublicShareUrl(), []);
  const content = useMemo(
    () => buildShareContent(kind, stats, shareUrl),
    [kind, stats, shareUrl]
  );
  const intents = useMemo(() => buildSocialIntentUrls(content), [content]);

  useEffect(() => {
    if (!open) return;
    let revoked = false;
    let objectUrl: string | null = null;

    setCopied(false);
    setShareNote(null);

    void renderMilestoneCardPng(content, stats).then((blob) => {
      if (revoked || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setCardBlob(blob);
      setPreviewUrl(objectUrl);
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      revoked = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      setPreviewUrl(null);
      setCardBlob(null);
    };
  }, [open, content, stats, onClose]);

  if (!open) return null;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${content.shareText}\n${content.url}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setShareNote('Copy failed — select and copy the URL below manually.');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      if (
        cardBlob &&
        typeof File !== 'undefined' &&
        typeof navigator.canShare === 'function'
      ) {
        const file = new File([cardBlob], `clearmind-${kind}.png`, {
          type: 'image/png',
        });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: content.headline,
            text: content.shareText,
            url: content.url,
            files: [file],
          });
          return;
        }
      }
      await navigator.share({
        title: content.headline,
        text: content.shareText,
        url: content.url,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setShareNote('Device share dismissed — use Copy or the social links below.');
    }
  };

  const handleDownloadCard = () => {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = `clearmind-${kind}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/80 backdrop-blur-sm p-0 md:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-lg rounded-t-3xl md:rounded-2xl bg-[#0D0D0D] border-t md:border border-[#262626] p-5 sm:p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="share-modal-title"
              className="text-base font-semibold text-[#F5F5F5]"
            >
              {content.headline}
            </h2>
            <p className="text-xs text-[#A3A3A3] mt-0.5">{content.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-transparent text-[#A3A3A3] hover:text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Rendered 1200x630 Share Card Preview */}
        <div className="rounded-xl overflow-hidden border border-[#262626] bg-[#000000] aspect-[1200/630] flex items-center justify-center">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`${content.headline} share card`}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-xs text-[#A3A3A3]">
              Generating share card...
            </span>
          )}
        </div>

        {/* Primary Share Actions */}
        <div className="flex flex-wrap gap-2.5">
          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#38BDF8] text-[#000000] text-xs font-semibold hover:bg-[#56CCF9] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              <span>Share Now</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-[#F5F5F5] text-xs font-medium hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                <span className="text-[#34D399]">Copied Invite</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy Text &amp; Link</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadCard}
            disabled={!previewUrl}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#181818] border border-[#262626] text-[#F5F5F5] text-xs font-medium hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Save PNG</span>
          </button>
        </div>

        {/* Direct Social Post Links (no window.open) */}
        <div className="pt-1 border-t border-[#262626] space-y-2.5">
          <p className="text-xs text-[#A3A3A3]">Post directly to</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['X / Twitter', intents.x],
                ['LinkedIn', intents.linkedin],
                ['WhatsApp', intents.whatsapp],
                ['Reddit', intents.reddit],
              ] as const
            ).map(([label, href]) => (
              <a
                key={label}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#000000] border border-[#262626] text-xs font-medium text-[#F5F5F5] hover:border-[#38BDF8] hover:bg-[#38BDF8]/10 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <span>{label}</span>
                <ExternalLink className="w-3 h-3 text-[#A3A3A3]" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>

        {shareNote && (
          <p className="text-xs text-[#FBBF24]" role="status">
            {shareNote}
          </p>
        )}
      </div>
    </div>
  );
}
