import { useCallback, useState } from 'react';
import { PARALLAX_CARDS } from './data/cards';
import type { AppViewMode, PackStageState } from './types/card';
import { ParallaxCardStage } from './components/ParallaxCardStage';
import { BoosterPackStage } from './components/BoosterPackStage';
import { BottomNav } from './components/BottomNav';

/**
 * 豆豆全息视差卡牌主应用
 * 包含 4 种稀有度同屏网格展示页与多稀有度铝箔拆卡包（Pack）动画页
 */
export function App() {
  const [mode, setMode] = useState<AppViewMode>('cards');
  const [packState, setPackState] = useState<PackStageState>('sealed');
  const [packActionSignal, setPackActionSignal] = useState(0);

  const handleModeChange = useCallback((nextMode: AppViewMode) => {
    setMode(nextMode);
    if (nextMode === 'pack') {
      setPackState('sealed');
      setPackActionSignal(0);
    }
  }, []);

  const handlePackAction = useCallback(() => {
    setPackActionSignal((prev) => prev + 1);
  }, []);

  return (
    <main className="app-shell">
      {mode === 'cards' ? (
        <ParallaxCardStage cards={PARALLAX_CARDS} />
      ) : (
        <BoosterPackStage
          cards={PARALLAX_CARDS}
          actionSignal={packActionSignal}
          onStateChange={setPackState}
        />
      )}

      <BottomNav
        mode={mode}
        cardCount={PARALLAX_CARDS.length}
        packState={packState}
        onModeChange={handleModeChange}
        onPackAction={handlePackAction}
      />
    </main>
  );
}

export default App;
