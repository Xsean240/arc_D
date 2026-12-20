import { useEffect } from 'react';
import { BottomNav } from '@/components/BottomNav';
import { HakimiStage } from '@/components/HakimiStage';
import { ExplorePage } from '@/pages/ExplorePage';
import { ItemDetailPage } from '@/pages/ItemDetailPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { MorePage } from '@/pages/MorePage';
import { ReviewPage } from '@/pages/ReviewPage';
import { useAppStore } from '@/stores/useAppStore';
import { safeCssBgImage } from '@/utils/url';

export function App() {
  const activeTab = useAppStore((s) => s.activeTab);
  const selectedItemId = useAppStore((s) => s.selectedItemId);
  const themePreset = useAppStore((s) => s.themePreset);
  const colorMode = useAppStore((s) => s.colorMode);
  const backgroundImageUrl = useAppStore((s) => s.backgroundImageUrl);
  const backgroundBlurPx = useAppStore((s) => s.backgroundBlurPx);
  const backgroundScrimOpacity = useAppStore((s) => s.backgroundScrimOpacity);
  const reducedMotion = useAppStore((s) => s.reducedMotion);
  const serifReading = useAppStore((s) => s.serifReading);
  const enablePosterHoverLift = useAppStore((s) => s.enablePosterHoverLift);
  const safeBgImage = safeCssBgImage(backgroundImageUrl);
  const effectiveBgImage = themePreset === 'hakimi' ? undefined : safeBgImage;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('theme-switching');
    root.dataset.theme = themePreset;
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
  }, [themePreset, colorMode, effectiveBgImage, reducedMotion, serifReading, enablePosterHoverLift]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden md:flex-row">
      {/* 哈基米之力：专属解构主义画报背景舞台（启用时屏蔽自定义壁纸） */}
      {themePreset === 'hakimi' && <HakimiStage />}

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

      <div className="relative z-20 shrink-0 md:h-full">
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
