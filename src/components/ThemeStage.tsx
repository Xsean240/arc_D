import { GlitchStage } from '@/components/GlitchStage';
import { HakimiStage } from '@/components/HakimiStage';
import { useAppStore } from '@/stores/useAppStore';

export function ThemeStage() {
  const themePreset = useAppStore((s) => s.themePreset);
  if (themePreset === 'hakimi') return <HakimiStage />;
  if (themePreset === 'glitch') return <GlitchStage />;
  return null;
}
