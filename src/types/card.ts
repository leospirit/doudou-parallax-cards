/**
 * 卡牌稀有度等级
 * R: 典藏银翠 | SR: 霞光粉金 | SSR: 炫彩全息 | UR: 黑金秘境
 */
export type CardRarity = 'R' | 'SR' | 'SSR' | 'UR';

/**
 * 视差卡牌资产与稀有度配置类型
 */
export interface ParallaxCardConfig {
  /** 卡牌唯一标识 */
  id: string;
  /** 卡牌显示名称 */
  name: string;
  /** 卡牌编号 / 系列说明 */
  subtitle: string;
  /** 稀有度等级 */
  rarity: CardRarity;
  /** 稀有度中文风格名 */
  rarityTitle: string;
  /** 传给 GLSL 着色器的稀有度索引（0:R, 1:SR, 2:SSR, 3:UR） */
  rarityIndex: number;
  /** 前景透明抠图路径 */
  foregroundUrl: string;
  /** 中景悬浮元素透明图路径 */
  midgroundUrl: string;
  /** 背景图层路径 */
  backgroundUrl: string;
  /** 深度与浮雕遮罩路径（R: 前景遮罩, G: 3D 浮雕高度, B: 边缘轮廓） */
  zonesUrl: string;
  /** 卡背纹理路径 */
  backUrl: string;
  /** 主题点缀色（十六进制） */
  accentColor: string;
}

/**
 * 当前展示视图模式
 */
export type AppViewMode = 'cards' | 'pack';

/**
 * 拆卡包动画阶段
 */
export type PackStageState = 'sealed' | 'tearing' | 'revealing' | 'revealed';
