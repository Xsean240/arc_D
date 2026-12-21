import { DownloadSimple } from '@phosphor-icons/react';
import { useMemo, useState } from 'react';
import { ModalShell } from '@/components/ModalShell';
import { useAppStore } from '@/stores/useAppStore';
import {
  renderEntryShareCard,
  type ShareCardRoundRow,
  type ShareCardTemplateId,
} from '@/utils/export';
import { triggerDataUrlDownload } from '@/utils/file';

const TEMPLATES: { id: ShareCardTemplateId; label: string }[] = [
  { id: 'ticket', label: '实体票根' },
  { id: 'library_card', label: '馆藏借阅卡' },
  { id: 'bookmark', label: '复古书摘' },
  { id: 'minimal', label: '极简杂志' },
];

interface ShareCardModalProps {
  itemTitle: string;
  categoryName: string;
  dateText: string;
  rating: number | null;
  roundLabel: string;
  bodyText: string;
  creatorText?: string | null;
  releaseYear?: number | null;
  serialCode?: string | null;
  roundRows?: ShareCardRoundRow[];
  defaultTemplate?: ShareCardTemplateId;
  onClose: () => void;
}

export function ShareCardModal({
  itemTitle,
  categoryName,
  dateText,
  rating,
  roundLabel,
  bodyText,
  creatorText,
  releaseYear,
  serialCode,
  roundRows,
  defaultTemplate = 'ticket',
  onClose,
}: ShareCardModalProps) {
  const themePreset = useAppStore((s) => s.themePreset);
  const isHakimi = themePreset === 'hakimi';
  const isGlitch = themePreset === 'glitch';
  const [template, setTemplate] = useState<ShareCardTemplateId>(defaultTemplate);

  const rendered = useMemo(
    () =>
      renderEntryShareCard({
        template,
        itemTitle,
        categoryName,
        dateText,
        rating,
        roundLabel,
        bodyText,
        creatorText,
        releaseYear,
        serialCode,
        roundRows,
      }),
    [
      bodyText,
      categoryName,
      creatorText,
      dateText,
      itemTitle,
      rating,
      releaseYear,
      roundLabel,
      roundRows,
      serialCode,
      template,
    ],
  );

  return (
    <ModalShell
      title="精美分享长图"
      ariaLabel="精美分享长图"
      hakimiTag="DARKROOM // PRINT PROOF"
      onClose={onClose}
      maxWidthClass="max-w-md"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="pressable rounded-xl px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: 'var(--surface-subtle)' }}
          >
            关闭
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDataUrlDownload(`${itemTitle}-${dateText}-share.png`, rendered.dataUrl)
            }
            className="pressable inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <DownloadSimple weight="duotone" className="h-4 w-4" />
            保存长图 PNG
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTemplate(t.id)}
            className="pressable rounded-xl px-2.5 py-1.5 text-xs font-medium"
            style={{
              backgroundColor: template === t.id ? 'var(--accent)' : 'var(--surface-subtle)',
              color: template === t.id ? '#ffffff' : 'var(--text-secondary)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {rendered.truncated && (
        <p className="mt-2.5 text-xs text-amber-600">
          正文较长，已按移动端画布安全高度自动摘录防白屏。
        </p>
      )}

      {isGlitch ? (
        <div
          className="relative mt-4 overflow-hidden border px-5 pb-5 pt-8"
          style={{
            backgroundColor: '#090c14',
            borderColor: 'var(--glitch-cyan)',
            boxShadow: '-2px -2px 0px var(--glitch-cyan), 2px 2px 0px var(--glitch-magenta)',
          }}
        >
          <div className="pointer-events-none absolute inset-x-3.5 top-2 flex items-center justify-between font-mono text-[10px] font-bold tracking-widest">
            <span style={{ color: 'var(--glitch-cyan)' }}>PLAY ▶ {dateText.replace(/-/g, ':')}:08</span>
            <span style={{ color: 'var(--glitch-acid-bg)' }}>SP · HI-FI</span>
          </div>
          <div className="mx-auto max-w-[330px] border border-white/20 shadow-[0_14px_30px_rgba(0,0,0,0.65)]">
            <img src={rendered.dataUrl} alt="分享长图预览" className="block w-full" />
          </div>
        </div>
      ) : isHakimi ? (
        <div
          className="relative mt-4 overflow-hidden px-5 pb-5 pt-7"
          style={{
            backgroundColor: '#121520',
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
            backgroundSize: '16px 16px',
          }}
        >
          {/* 暗房晾晒钢丝与冲印夹 */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-3.5 h-px bg-white/30"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1.5 z-10 h-5 w-3.5 -translate-x-1/2 border border-black/40"
            style={{ backgroundColor: 'var(--hakimi-ochre)' }}
          />
          <div className="mx-auto max-w-[330px] -rotate-1 shadow-[0_18px_36px_rgba(0,0,0,0.55)] transition-transform duration-200 hover:rotate-0">
            <img src={rendered.dataUrl} alt="分享长图预览" className="block w-full" />
          </div>
        </div>
      ) : (
        <div
          className="mt-3 overflow-hidden rounded-2xl border"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <img src={rendered.dataUrl} alt="分享长图预览" className="w-full" />
        </div>
      )}
    </ModalShell>
  );
}
