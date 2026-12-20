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
  /** 释放单卡独享的几何体与材质资源 */
  dispose: () => void;
}

/**
 * 按 WebGLRenderer 维度共享纹理池，避免 14 张卡重复请求与显存冗余
 */
const rendererTexturePools = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Texture>>();
const sharedLoader = new THREE.TextureLoader();

function getSharedTexture(
  renderer: THREE.WebGLRenderer,
  url: string,
  isLinear = false
): THREE.Texture {
  let pool = rendererTexturePools.get(renderer);
  if (!pool) {
    pool = new Map<string, THREE.Texture>();
    rendererTexturePools.set(renderer, pool);
  }

  const key = `${url}|${isLinear ? 'lin' : 'srgb'}`;
  const cached = pool.get(key);
  if (cached) return cached;

  const tex = sharedLoader.load(url);
  if (isLinear) {
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
  } else {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  tex.needsUpdate = true;
  pool.set(key, tex);
  return tex;
}

/**
 * 销毁渲染器关联的共享纹理池（在组件卸载 renderer.dispose() 前调用）
 */
export function disposeRendererTextures(renderer: THREE.WebGLRenderer): void {
  const pool = rendererTexturePools.get(renderer);
  if (!pool) return;
  pool.forEach((tex) => tex.dispose());
  pool.clear();
  rendererTexturePools.delete(renderer);
}

/**
 * 创建五层 3D 景深盒（Diorama）结构的 Three.js 卡牌对象
 */
export function createParallaxCardMesh(
  initialConfig: ParallaxCardConfig,
  renderer: THREE.WebGLRenderer,
  cardWidth = 2.25
): ParallaxCardHandle {
  const cardHeight = cardWidth * 1.29;
  const loadTex = (url: string, isLinear = false) => getSharedTexture(renderer, url, isLinear);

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
  };

  return {
    cardGroup,
    shadowMesh,
    update,
    setCardConfig,
    dispose,
  };
}
