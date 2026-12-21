import { useAppStore, type NavTab } from '@/stores/useAppStore';

const GLITCH_OSD: Record<
  NavTab | 'detail',
  { watermark: string; ch: string; status: string }
> = {
  library: { watermark: 'ARCHIVE', ch: 'CH·01', status: 'REC ● TAPE-A1 // SYNC_LOCKED' },
  review: { watermark: 'PLAYBACK', ch: 'CH·02', status: 'REW ◀◀ TRACE-B2 // TIME_DRIFT' },
  explore: { watermark: 'SCANNER', ch: 'CH·03', status: 'SEEK ▶▶ FREQ-C3 // NET_SNIFF' },
  more: { watermark: 'SYS_BIOS', ch: 'CH·04', status: 'CFG :: KERNEL-D4 // OVERRIDE' },
  detail: { watermark: 'FRAME_DUMP', ch: '0xF9', status: 'HOLD ❚❚ SECTOR-X9 // RAW_MEM' },
};

/**
 * 「错帧信号」专属背景舞台：
 * - 极低透明度青/品红 3px 错位断层竖线 + 坐标十字准星
 * - 1px/4px 极淡静态水平扫描纹（<= 0.05）+ 14s 缓慢掠过的追踪扫线（减弱动态时自动停用）
 * - 随当前路由实时切换的镂空等宽巨字水印与磁带 OSD 追踪标尺
 */
export function GlitchStage() {
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const osd = GLITCH_OSD[selectedItemId ? 'detail' : activeTab];

  return (
    <div
      aria-hidden="true"
      className="glitch-stage pointer-events-none fixed inset-0 z-[1] overflow-hidden select-none"
    >
      {/* 1px/4px 极淡水平扫描线网罩 */}
      <div className="glitch-scanline-grid absolute inset-0" />

      {/* 14 秒缓慢下掠追踪线（data-reduced-motion="true" 下隐藏） */}
      <div className="glitch-tracking-beam" />

      {/* 非对称断层竖线（青/品红 3px 错位）与坐标准星 */}
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
      >
        <g strokeWidth="1" fill="none">
          {/* 左侧主信号断层 */}
          <line x1="238" y1="0" x2="238" y2="390" stroke="var(--glitch-cyan)" strokeOpacity="0.14" />
          <line x1="241" y1="360" x2="241" y2="900" stroke="var(--glitch-magenta)" strokeOpacity="0.13" />
          {/* 右侧追踪分轨线 */}
          <line x1="1186" y1="0" x2="1186" y2="540" stroke="var(--glitch-cyan)" strokeOpacity="0.12" strokeDasharray="18 8 3 8" />
          <line x1="1189" y1="510" x2="1189" y2="900" stroke="var(--glitch-magenta)" strokeOpacity="0.12" />
          {/* 水平切片参考基准线 */}
          <line x1="180" y1="148" x2="1320" y2="148" stroke="var(--glitch-ink)" strokeOpacity="0.06" strokeDasharray="4 14" />
          <line x1="260" y1="742" x2="1280" y2="742" stroke="var(--glitch-cyan)" strokeOpacity="0.09" strokeDasharray="36 16" />
          {/* 右上磁带计米器刻度扇区 */}
          <g transform="translate(1280, 128)" stroke="var(--glitch-cyan)" strokeOpacity="0.16">
            <rect x="-56" y="-28" width="112" height="56" strokeDasharray="8 6" />
            <rect x="-53" y="-25" width="112" height="56" stroke="var(--glitch-magenta)" strokeOpacity="0.14" strokeDasharray="8 6" />
            <line x1="-70" y1="0" x2="-42" y2="0" />
            <line x1="42" y1="0" x2="70" y2="0" />
          </g>
          {/* 坐标十字准星 */}
          {[
            [238, 148],
            [760, 148],
            [1186, 524],
            [380, 742],
          ].map(([cx, cy], idx) => (
            <g key={idx} transform={`translate(${cx}, ${cy})`} stroke="var(--glitch-ink)" strokeOpacity="0.18">
              <line x1="-7" y1="0" x2="7" y2="0" />
              <line x1="0" y1="-7" x2="0" y2="7" />
            </g>
          ))}
        </g>
      </svg>

      {/* 右下镂空等宽巨字水印 */}
      <div className="glitch-watermark-wrap">
        <span className="glitch-watermark-ch">{osd.ch}</span>
        <span className="glitch-watermark-word">{osd.watermark}</span>
      </div>

      {/* 右侧边缘磁带追踪 OSD 状态栏 */}
      <div className="glitch-osd-rail hidden lg:flex">
        <span className="glitch-osd-dot" />
        <span className="glitch-osd-code">{osd.status}</span>
        <span className="glitch-osd-rule" />
        <span className="glitch-osd-ch">{osd.ch}</span>
      </div>
    </div>
  );
}
