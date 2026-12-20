import { useAppStore, type NavTab } from '@/stores/useAppStore';

const STAGE_META: Record<
  NavTab | 'detail',
  { en: string; num: string; jp: string; code: string }
> = {
  library: { en: 'SPECIMEN', num: '01', jp: '記憶標本室', code: 'CAT // ARCHIVE-A1' },
  review: { en: 'CHRONICLE', num: '02', jp: '歳月巡礼録', code: 'LOG // ALMANAC-B2' },
  explore: { en: 'EXPEDITION', num: '03', jp: '未知探訪記', code: 'NET // RADAR-C3' },
  more: { en: 'ATELIER', num: '04', jp: '活版工房間', code: 'SYS // PRESS-D4' },
  detail: { en: 'MONOGRAPH', num: '録', jp: '私藏原稿帖', code: 'DOC // FOLIO-X9' },
};

/**
 * 「哈基米之力」专属解构主义画报舞台背景：
 * - 斜切双色纸张拼贴面 + 克莱因蓝 / 朱赤 / 芥黄包豪斯几何光带
 * - 随当前页面动态切换的巨幅镂空衬线水印与竖排刊记
 * - 精密星盘刻度环、印刷裁切十字线与真实纸张纤维噪点滤镜
 */
export function HakimiStage() {
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const meta = STAGE_META[selectedItemId ? 'detail' : activeTab];

  return (
    <div
      aria-hidden="true"
      className="hakimi-stage pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
    >
      {/* 斜切建筑色块面 */}
      <div className="hakimi-stage-plane" />

      {/* 包豪斯几何矢量舞台（星盘圆环 + 斜向构成主义双色光束 + 印刷定位十字） */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern
            id="hakimi-diag-hatch"
            width="14"
            height="14"
            patternTransform="rotate(35)"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="14"
              stroke="var(--hakimi-cobalt)"
              strokeWidth="1.2"
              strokeOpacity="0.13"
            />
          </pattern>
        </defs>

        {/* 右上角精密星盘 / 黑胶刻纹同心环 */}
        <g className="hakimi-astrolabe" transform="translate(1230, 170)">
          <circle
            r="290"
            fill="none"
            stroke="var(--hakimi-ink)"
            strokeOpacity="0.11"
            strokeWidth="1"
          />
          <circle
            r="232"
            fill="none"
            stroke="var(--accent)"
            strokeOpacity="0.22"
            strokeWidth="1.2"
            strokeDasharray="6 10"
          />
          <circle
            r="175"
            fill="none"
            stroke="var(--hakimi-cobalt)"
            strokeOpacity="0.18"
            strokeWidth="1"
            strokeDasharray="28 12 4 12"
          />
          <circle r="76" fill="url(#hakimi-diag-hatch)" />
          <line
            x1="-320"
            y1="0"
            x2="320"
            y2="0"
            stroke="var(--hakimi-ink)"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
          <line
            x1="0"
            y1="-320"
            x2="0"
            y2="320"
            stroke="var(--hakimi-ink)"
            strokeOpacity="0.08"
            strokeWidth="1"
          />
        </g>

        {/* 左下至右上的构成主义三色几何切带 */}
        <polygon
          points="-60,860 390,900 180,900 -60,790"
          fill="var(--hakimi-cobalt)"
          fillOpacity="0.09"
        />
        <line
          x1="980"
          y1="-40"
          x2="1480"
          y2="460"
          stroke="var(--accent)"
          strokeOpacity="0.22"
          strokeWidth="2.5"
        />
        <line
          x1="1002"
          y1="-40"
          x2="1502"
          y2="460"
          stroke="var(--hakimi-cobalt)"
          strokeOpacity="0.2"
          strokeWidth="1.2"
        />
        <circle cx="1138" cy="118" r="14" fill="var(--hakimi-ochre)" fillOpacity="0.55" />

        {/* 印刷裁切定位十字标（Crop Marks） */}
        {[
          [156, 76],
          [1388, 76],
          [156, 842],
          [1388, 842],
          [780, 128],
        ].map(([cx, cy], idx) => (
          <g
            key={idx}
            transform={`translate(${cx}, ${cy})`}
            stroke="var(--hakimi-ink)"
            strokeOpacity="0.24"
            strokeWidth="1.2"
          >
            <line x1="-9" y1="0" x2="9" y2="0" />
            <line x1="0" y1="-9" x2="0" y2="9" />
          </g>
        ))}
      </svg>

      {/* 右下巨幅镂空画报英文与序号水印 */}
      <div className="hakimi-watermark-en">
        <span className="hakimi-watermark-num">{meta.num}</span>
        <span>{meta.en}</span>
      </div>

      {/* 右侧边缘竖排杂志刊记与坐标铭文 */}
      <div className="hakimi-vertical-colophon hidden lg:flex">
        <span className="hakimi-colophon-code">{meta.code}</span>
        <span className="hakimi-colophon-rule" />
        <span className="hakimi-colophon-jp">{meta.jp}</span>
      </div>

      {/* SVG 纸张纤维颗粒质感层 */}
      <svg className="hakimi-grain-overlay h-full w-full">
        <filter id="hakimi-paper-noise">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves="2"
            stitchTiles="stitch"
          />
        </filter>
        <rect width="100%" height="100%" filter="url(#hakimi-paper-noise)" />
      </svg>
    </div>
  );
}
