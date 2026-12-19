import * as THREE from 'three';
import type { ParallaxCardConfig } from '../types/card';
import {
  CARD_BACK_FRAGMENT_SHADER,
  CARD_BG_FRAGMENT_SHADER,
  CARD_CHAR_FRAGMENT_SHADER,
  CARD_FRAME_FRAGMENT_SHADER,
  CARD_MID_FRAGMENT_SHADER,
  CARD_VERTEX_SHADER,
  SHADOW_FRAGMENT_SHADER,
} from '../shaders/parallax-card-shader';

/**
 * 3D 卡牌实例句柄，供外部动画循环实时更新倾斜角度、透明度与时间
 */
export interface ParallaxCardHandle {
  /** 卡牌主组（包含背面、背景深层、中景层、锐利立体人物层与最前画框玻璃层） */
  cardGroup: THREE.Group;
  /** 独立柔和地面投影网格 */
  shadowMesh: THREE.Mesh;
  /** 更新着色器状态 */
  update: (params: {
    tiltX: number;
    tiltY: number;
    time: number;
    hover: number;
    opacity?: number;
  }) => void;
  /** 动态切换展示的卡牌配置 */
  setCardConfig: (config: ParallaxCardConfig) => void;
  /** 释放 GPU 资源 */
  dispose: () => void;
}

function configureTexture(tex: THREE.Texture, renderer: THREE.WebGLRenderer): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

/**
 * 创建五层 3D 景深盒（Diorama）结构的 Three.js 卡牌对象
 * 背景、中景、人物、画框在物理 Z 轴明显分层，鼠标左右移动时呈现极强的立体空间错位感
 */
export function createParallaxCardMesh(
  initialConfig: ParallaxCardConfig,
  renderer: THREE.WebGLRenderer,
  cardWidth = 2.25
): ParallaxCardHandle {
  const cardHeight = cardWidth * 1.29;
  const loader = new THREE.TextureLoader();

  const texCache = new Map<string, THREE.Texture>();
  const loadTex = (url: string, isLinear = false) => {
    const cached = texCache.get(url);
    if (cached) return cached;
    const tex = loader.load(url);
    if (isLinear) {
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
    } else {
      configureTexture(tex, renderer);
    }
    texCache.set(url, tex);
    return tex;
  };

  const cardGroup = new THREE.Group();
  const planeGeo = new THREE.PlaneGeometry(cardWidth, cardHeight, 1, 1);

  const bgUniforms = {
    uBgTex: { value: loadTex(initialConfig.backgroundUrl) },
    uZonesTex: { value: loadTex(initialConfig.zonesUrl, true) },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uHover: { value: 0 },
    uRarity: { value: initialConfig.rarityIndex },
  };

  const midUniforms = {
    uMidTex: { value: loadTex(initialConfig.midgroundUrl) },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uRarity: { value: initialConfig.rarityIndex },
  };

  const charUniforms = {
    uFgTex: { value: loadTex(initialConfig.foregroundUrl) },
    uZonesTex: { value: loadTex(initialConfig.zonesUrl, true) },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uRarity: { value: initialConfig.rarityIndex },
  };

  const frameUniforms = {
    uTilt: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uRarity: { value: initialConfig.rarityIndex },
  };

  const backUniforms = {
    uBackTex: { value: loadTex(initialConfig.backUrl) },
    uTilt: { value: new THREE.Vector2(0, 0) },
    uTime: { value: 0 },
    uOpacity: { value: 1 },
    uHover: { value: 0 },
    uRarity: { value: initialConfig.rarityIndex },
  };

  const bgMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_BG_FRAGMENT_SHADER,
    uniforms: bgUniforms,
    transparent: true,
    side: THREE.FrontSide,
  });

  const midMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_MID_FRAGMENT_SHADER,
    uniforms: midUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const charMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_CHAR_FRAGMENT_SHADER,
    uniforms: charUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const frameMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_FRAME_FRAGMENT_SHADER,
    uniforms: frameUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const backMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: CARD_BACK_FRAGMENT_SHADER,
    uniforms: backUniforms,
    transparent: true,
    side: THREE.FrontSide,
  });

  // 物理 Z 轴五层景深盒：背景最深 -> 中景 -> 人物明显向前悬浮 -> 画框与玻璃扫光压在最前
  const bgMesh = new THREE.Mesh(planeGeo, bgMat);
  bgMesh.position.z = 0.008;
  bgMesh.renderOrder = 1;

  const midMesh = new THREE.Mesh(planeGeo, midMat);
  midMesh.position.z = cardWidth * 0.036;
  midMesh.renderOrder = 2;

  const charMesh = new THREE.Mesh(planeGeo, charMat);
  charMesh.position.z = cardWidth * 0.078;
  charMesh.renderOrder = 3;

  const frameMesh = new THREE.Mesh(planeGeo, frameMat);
  frameMesh.position.z = cardWidth * 0.095;
  frameMesh.renderOrder = 4;

  const backMesh = new THREE.Mesh(planeGeo, backMat);
  backMesh.position.z = -0.008;
  backMesh.rotation.y = Math.PI;
  backMesh.renderOrder = 1;

  cardGroup.add(bgMesh);
  cardGroup.add(midMesh);
  cardGroup.add(charMesh);
  cardGroup.add(frameMesh);
  cardGroup.add(backMesh);

  const shadowGeo = new THREE.PlaneGeometry(cardWidth * 1.38, cardHeight * 1.34, 1, 1);
  const shadowUniforms = { uOpacity: { value: 1 } };
  const shadowMat = new THREE.ShaderMaterial({
    vertexShader: CARD_VERTEX_SHADER,
    fragmentShader: SHADOW_FRAGMENT_SHADER,
    uniforms: shadowUniforms,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.set(0, -0.08, -0.45);

  const setCardConfig = (next: ParallaxCardConfig) => {
    bgUniforms.uBgTex.value = loadTex(next.backgroundUrl);
    bgUniforms.uZonesTex.value = loadTex(next.zonesUrl, true);
    bgUniforms.uRarity.value = next.rarityIndex;

    midUniforms.uMidTex.value = loadTex(next.midgroundUrl);
    midUniforms.uRarity.value = next.rarityIndex;

    charUniforms.uFgTex.value = loadTex(next.foregroundUrl);
    charUniforms.uZonesTex.value = loadTex(next.zonesUrl, true);
    charUniforms.uRarity.value = next.rarityIndex;

    frameUniforms.uRarity.value = next.rarityIndex;

    backUniforms.uBackTex.value = loadTex(next.backUrl);
    backUniforms.uRarity.value = next.rarityIndex;
  };

  const update = ({
    tiltX,
    tiltY,
    time,
    hover,
    opacity = 1,
  }: {
    tiltX: number;
    tiltY: number;
    time: number;
    hover: number;
    opacity?: number;
  }) => {
    bgUniforms.uTilt.value.set(tiltX, tiltY);
    bgUniforms.uTime.value = time;
    bgUniforms.uHover.value = hover;
    bgUniforms.uOpacity.value = opacity;

    midUniforms.uTilt.value.set(tiltX, tiltY);
    midUniforms.uTime.value = time;
    midUniforms.uOpacity.value = opacity;

    charUniforms.uTilt.value.set(tiltX, tiltY);
    charUniforms.uTime.value = time;
    charUniforms.uOpacity.value = opacity;

    frameUniforms.uTilt.value.set(tiltX, tiltY);
    frameUniforms.uTime.value = time;
    frameUniforms.uOpacity.value = opacity;

    backUniforms.uTilt.value.set(-tiltX, tiltY);
    backUniforms.uTime.value = time;
    backUniforms.uHover.value = hover;
    backUniforms.uOpacity.value = opacity;

    shadowUniforms.uOpacity.value = opacity;
  };

  const dispose = () => {
    planeGeo.dispose();
    shadowGeo.dispose();
    bgMat.dispose();
    midMat.dispose();
    charMat.dispose();
    frameMat.dispose();
    backMat.dispose();
    shadowMat.dispose();
    texCache.forEach((tex) => tex.dispose());
    texCache.clear();
  };

  return {
    cardGroup,
    shadowMesh,
    update,
    setCardConfig,
    dispose,
  };
}
