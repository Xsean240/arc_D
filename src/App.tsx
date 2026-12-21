import { useEffect } from 'react';
import { BottomNav } from '@/components/BottomNav';
import { ThemeStage } from '@/components/ThemeStage';
import { isArtTheme } from '@/constants/themes';
import { ExplorePage } from '@/pages/ExplorePage';
import { ItemDetailPage } from '@/pages/ItemDetailPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { MorePage } from '@/pages/MorePage';
import { ReviewPage } from '@/pages/ReviewPage';
import { useAppStore } from '@/stores/useAppStore';
import { pushBackHandler } from '@/utils/backStack';
import { safeCssBgImage } from '@/utils/url';

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const closeItemDetail = useAppStore((s) => s.closeItemDetail);
  const themePreset = useAppStore((s) => s.themePreset);
  const colorMode = useAppStore((s) => s.colorMode);
  const backgroundImageUrl = useAppStore((s) => s.backgroundImageUrl);
  const backgroundBlurPx = useAppStore((s) => s.backgroundBlurPx);
  const backgroundScrimOpacity = useAppStore((s) => s.backgroundScrimOpacity);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const serifReading = useAppStore((s) => s.serifReading);
  const enablePosterHoverLift = useAppStore((s) => s.enablePosterHoverLift);
  const safeBgImage = safeCssBgImage(backgroundImageUrl);
  const artThemeActive = isArtTheme(themePreset);
  const effectiveBgImage = artThemeActive ? undefined : safeBgImage;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.dataset.theme = themePreset;
    root.dataset.artTheme = artThemeActive ? 'true' : 'false';
    root.dataset.mode = colorMode;
    root.dataset.hasBg = effectiveBgImage ? 'true' : 'false';
    root.dataset.reducedMotion = reducedMotion ? 'true' : 'false';
    root.dataset.serifReading = serifReading ? 'true' : 'false';
    root.dataset.posterLift = enablePosterHoverLift ? 'true' : 'false';
    void window.getComputedStyle(root).backgroundColor;
    const raf = window.requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
    return () => {
      window.cancelAnimationFrame(raf);
      root.classList.remove('theme-switching');
    };
  }, [themePreset, artThemeActive, colorMode, effectiveBgImage, reducedMotion, serifReading, enablePosterHoverLift]);

  // 安卓系统侧滑返回 / 硬件返回键支持：非首页标签优先退回藏品库，详情页优先退回列表
  useEffect(() => {
    if (activeTab === 'library') return;
    return pushBackHandler(() => setActiveTab('library'));
  }, [activeTab, setActiveTab]);

  useEffect(() => {
    if (!selectedItemId) return;
    return pushBackHandler(() => closeItemDetail());
  }, [closeItemDetail, selectedItemId]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden md:flex-row">
      {/* 独立艺术主题专属背景舞台（启用时屏蔽自定义壁纸） */}
      <ThemeStage />

      {/* 自定义背景图层（仅在经典主题色下生效） */}
      {effectiveBgImage && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center transition-all duration-300"
            style={{
              backgroundImage: effectiveBgImage,
              filter: backgroundBlurPx > 0 ? `blur(${backgroundBlurPx}px)` : undefined,
              transform: backgroundBlurPx > 0 ? 'scale(1.06)' : undefined,
            }}
          />
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: 'var(--surface)',
              opacity: backgroundScrimOpacity,
            }}
          />
        </div>
      )}

      {/* 手机端进入作品详情页时隐藏底部标签栏，释放完整阅读高度并防误触；桌面端常驻侧栏 */}
      <div className={`relative z-20 shrink-0 md:h-full ${selectedItemId ? 'hidden md:block' : ''}`}>
        <BottomNav />
      </div>

      <main className="relative z-10 min-h-0 flex-1 overflow-hidden">
        {selectedItemId ? (
          <ItemDetailPage itemId={selectedItemId} />
        ) : (
          <>
            {activeTab === 'library' && <LibraryPage />}
            {activeTab === 'review' && <ReviewPage />}
            {activeTab === 'explore' && <ExplorePage />}
            {activeTab === 'more' && <MorePage />}
          </>
        )}
      </main>
    </div>
  );
}
