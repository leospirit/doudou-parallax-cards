import type { AppViewMode, PackStageState } from '../types/card';

interface BottomNavProps {
  /** 当前所处视图模式 */
  mode: AppViewMode;
  /** 卡牌总数 */
  cardCount: number;
  /** 拆卡包当前阶段（仅在 pack 模式下使用） */
  packState: PackStageState;
  /** 切换视图模式回调 */
  onModeChange: (mode: AppViewMode) => void;
  /** 在拆卡包模式下触发自动播放或重置 */
  onPackAction: () => void;
}

/**
 * 底部悬浮胶囊导航栏（复刻原站极简圆角胶囊交互风格）
 */
export function BottomNav({
  mode,
  cardCount,
  packState,
  onModeChange,
  onPackAction,
}: BottomNavProps) {
  const cardLabel = cardCount === 1 ? '1 card' : `${cardCount} cards`;
  const packActionLabel = packState === 'sealed' ? 'Play' : 'Reset';

  return (
    <nav className="bottom-nav" aria-label="Parallax Cards">
      <button
        type="button"
        className={`nav-pill-btn ${mode === 'cards' ? 'active' : ''}`}
        onClick={() => onModeChange('cards')}
        aria-pressed={mode === 'cards'}
      >
        {cardLabel}
      </button>

      <button
        type="button"
        className={`nav-pill-btn ${mode === 'pack' ? 'active' : ''}`}
        onClick={() => onModeChange('pack')}
        aria-pressed={mode === 'pack'}
      >
        Pack
      </button>

      {mode === 'pack' && (
        <>
          <span className="nav-pill-divider" aria-hidden="true" />
          <button
            type="button"
            className="nav-pill-btn nav-pill-action"
            onClick={onPackAction}
          >
            {packActionLabel}
          </button>
        </>
      )}
    </nav>
  );
}
