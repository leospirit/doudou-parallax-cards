import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { PackStageState, ParallaxCardConfig } from '../types/card';
import {
  createParallaxCardMesh,
  disposeRendererTextures,
  type ParallaxCardHandle,
} from '../utils/create-card-mesh';
import {
  PACK_BURST_FRAGMENT_SHADER,
  PACK_BURST_VERTEX_SHADER,
  PACK_FRAGMENT_SHADER,
  PACK_VERTEX_SHADER,
} from '../shaders/foil-pack-shader';

interface BoosterPackStageProps {
  /** 卡包可抽出的卡牌池（每次重抽轮流体验不同稀有度） */
  cards: ParallaxCardConfig[];
  /** 外部动作指令计数（点击底部 Play / Reset 时递增） */
  actionSignal: number;
  /** 拆包阶段变化回调，同步给底部导航栏 */
  onStateChange: (state: PackStageState) => void;
}

const TEAR_LINE_Y = 0.805;

/**
 * 铝箔拆卡包（Booster Pack）交互舞台
 * 支持横向滑动撕开铝箔封口、顶部封条飞离、轮流抽出不同稀有度豆豆卡并自由 3D 检视与翻转
 */
export function BoosterPackStage({
  cards,
  actionSignal,
  onStateChange,
}: BoosterPackStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardHandleRef = useRef<ParallaxCardHandle | null>(null);

  const [packState, setPackState] = useState<PackStageState>('sealed');
  const [isFlipped, setIsFlipped] = useState(false);
  // 首包默认展示 UR 黑金艺术家，后续每次 Reset 从 14 张职业卡池中随机不重复轮抽
  const [drawIndex, setDrawIndex] = useState(0);
  const drawnPoolRef = useRef<Set<number>>(new Set([0]));

  const activeCard = cards[drawIndex] ?? cards[0];

  const stateRef = useRef({
    stage: 'sealed' as PackStageState,
    tearProgress: 0,
    tearTarget: 0,
    autoPlaying: false,
    revealProgress: 0,
    stripFlyProgress: 0,
    burstProgress: 0,
    rarityIndex: activeCard.rarityIndex,
    targetTiltX: 0,
    targetTiltY: 0,
    currentTiltX: 0,
    currentTiltY: 0,
    hoverTarget: 0,
    hoverCurrent: 0,
    flipTarget: 0,
    flipCurrent: 0,
    isDraggingTear: false,
    dragStartX: 0,
    dragStartProgress: 0,
    pointerDownX: 0,
    pointerDownY: 0,
  });

  const syncStage = (next: PackStageState) => {
    if (stateRef.current.stage === next) return;
    stateRef.current.stage = next;
    setPackState(next);
    onStateChange(next);
  };

  useEffect(() => {
    stateRef.current.flipTarget = isFlipped ? 1 : 0;
  }, [isFlipped]);

  useEffect(() => {
    cardHandleRef.current?.setCardConfig(activeCard);
    stateRef.current.rarityIndex = activeCard.rarityIndex;
  }, [activeCard]);

  // 响应底部导航栏 Play / Reset 按钮
  useEffect(() => {
    if (actionSignal === 0) return;
    const s = stateRef.current;

    if (s.stage === 'sealed') {
      s.autoPlaying = true;
      syncStage('tearing');
    } else {
      // 重置并切换到下一张不同稀有度的卡
      s.autoPlaying = false;
      s.tearProgress = 0;
      s.tearTarget = 0;
      s.revealProgress = 0;
      s.stripFlyProgress = 0;
      s.burstProgress = 0;
      s.flipTarget = 0;
      s.flipCurrent = 0;
      setIsFlipped(false);
      // 从未抽过的索引中随机挑选，全部抽完后自动重置卡池
      if (drawnPoolRef.current.size >= cards.length) {
        drawnPoolRef.current.clear();
      }
      const candidates: number[] = [];
      for (let i = 0; i < cards.length; i++) {
        if (!drawnPoolRef.current.has(i)) candidates.push(i);
      }
      const nextIdx =
        candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : (drawIndex + 1) % cards.length;
      drawnPoolRef.current.add(nextIdx);
      setDrawIndex(nextIdx);
      syncStage('sealed');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actionSignal, cards.length]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    camera.position.set(0, 0, 7.6);

    // 1. 内含的豆豆全息视差卡（支持动态切换不同稀有度）
    const cardHandle = createParallaxCardMesh(activeCard, renderer, 2.28);
    cardHandleRef.current = cardHandle;
    scene.add(cardHandle.shadowMesh);
    scene.add(cardHandle.cardGroup);

    // 2. 铝箔卡包主体 + 顶部可撕封条
    const loader = new THREE.TextureLoader();
    const backTex = loader.load(activeCard.backUrl);
    backTex.colorSpace = THREE.SRGBColorSpace;
    backTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const packWidth = 2.68;
    const packHeight = 3.75;
    const packGeo = new THREE.PlaneGeometry(packWidth, packHeight, 28, 36);

    const bodyUniforms = {
      uBackTex: { value: backTex },
      uTilt: { value: new THREE.Vector2(0, 0) },
      uTime: { value: 0 },
      uTearY: { value: TEAR_LINE_Y },
      uTearProgress: { value: 0 },
      uIsTopStrip: { value: 0 },
      uOpacity: { value: 1 },
    };

    const stripUniforms = {
      uBackTex: { value: backTex },
      uTilt: { value: new THREE.Vector2(0, 0) },
      uTime: { value: 0 },
      uTearY: { value: TEAR_LINE_Y },
      uTearProgress: { value: 0 },
      uIsTopStrip: { value: 1 },
      uOpacity: { value: 1 },
    };

    const packBodyMat = new THREE.ShaderMaterial({
      vertexShader: PACK_VERTEX_SHADER,
      fragmentShader: PACK_FRAGMENT_SHADER,
      uniforms: bodyUniforms,
      transparent: true,
      side: THREE.DoubleSide,
    });

    const packStripMat = new THREE.ShaderMaterial({
      vertexShader: PACK_VERTEX_SHADER,
      fragmentShader: PACK_FRAGMENT_SHADER,
      uniforms: stripUniforms,
      transparent: true,
      side: THREE.DoubleSide,
    });

    const packGroup = new THREE.Group();
    const packBodyMesh = new THREE.Mesh(packGeo, packBodyMat);
    const packStripMesh = new THREE.Mesh(packGeo, packStripMat);
    packStripMesh.position.z = 0.005;

    packGroup.add(packBodyMesh);
    packGroup.add(packStripMesh);
    scene.add(packGroup);

    // 3. 撕包瞬间稀有度专属光影爆发平面（位于卡包与抽出卡片之间，加法混合发光）
    const burstGeo = new THREE.PlaneGeometry(7.6, 7.6, 1, 1);
    const burstUniforms = {
      uTearProgress: { value: 0 },
      uBurst: { value: 0 },
      uTime: { value: 0 },
      uRarity: { value: activeCard.rarityIndex },
    };
    const burstMat = new THREE.ShaderMaterial({
      vertexShader: PACK_BURST_VERTEX_SHADER,
      fragmentShader: PACK_BURST_FRAGMENT_SHADER,
      uniforms: burstUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    const burstMesh = new THREE.Mesh(burstGeo, burstMat);
    burstMesh.position.set(0, 0.15, 0.36);
    burstMesh.renderOrder = 10;
    scene.add(burstMesh);

    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.position.z = width < 520 ? 9.0 : 7.5;
      camera.updateProjectionMatrix();
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;
      const s = stateRef.current;

      if (s.autoPlaying && s.stage === 'tearing') {
        s.tearTarget = Math.min(1, s.tearTarget + dt * 1.45);
        if (s.tearTarget >= 0.99) {
          s.autoPlaying = false;
          syncStage('revealing');
        }
      }

      s.tearProgress += (s.tearTarget - s.tearProgress) * 0.18;

      if (s.stage === 'revealing') {
        s.stripFlyProgress = Math.min(1, s.stripFlyProgress + dt * 1.6);
        s.burstProgress = Math.min(1, s.burstProgress + dt * 0.92);
        s.revealProgress = Math.min(1, s.revealProgress + dt * 1.05);
        if (s.revealProgress >= 0.995) {
          s.revealProgress = 1;
          syncStage('revealed');
        }
      } else if (s.stage === 'revealed' && s.burstProgress < 1) {
        // 卡片到位后让圣光余晖自然收尾
        s.burstProgress = Math.min(1, s.burstProgress + dt * 1.1);
      }

      burstUniforms.uTearProgress.value = s.tearProgress;
      burstUniforms.uBurst.value = s.burstProgress;
      burstUniforms.uTime.value = elapsed;
      burstUniforms.uRarity.value = s.rarityIndex;
      burstMesh.visible = s.tearProgress > 0.02 || (s.burstProgress > 0.001 && s.burstProgress < 0.999);

      const idleX = Math.sin(elapsed * 0.9) * 0.14 * (1 - s.hoverCurrent);
      const idleY = Math.cos(elapsed * 0.7) * 0.09 * (1 - s.hoverCurrent);
      s.currentTiltX += (s.targetTiltX + idleX - s.currentTiltX) * 0.11;
      s.currentTiltY += (s.targetTiltY + idleY - s.currentTiltY) * 0.11;
      s.hoverCurrent += (s.hoverTarget - s.hoverCurrent) * 0.1;
      s.flipCurrent += (s.flipTarget - s.flipCurrent) * 0.095;

      const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
      const revEase = easeOut(s.revealProgress);
      const stripEase = easeOut(s.stripFlyProgress);

      const packOpacity = Math.max(0, 1 - Math.max(0, (s.revealProgress - 0.35) / 0.55));
      packGroup.visible = packOpacity > 0.01;

      packGroup.rotation.y = s.currentTiltX * 0.28;
      packGroup.rotation.x = -s.currentTiltY * 0.22;
      packGroup.position.y = -revEase * 2.1 + Math.sin(elapsed * 1.2) * 0.03 * (1 - revEase);
      packGroup.position.z = 0.25 - revEase * 0.4;

      packStripMesh.position.x = stripEase * 1.85;
      packStripMesh.position.y = stripEase * 1.25;
      packStripMesh.position.z = 0.005 + stripEase * 0.7;
      packStripMesh.rotation.z = -stripEase * 0.65;
      packStripMesh.rotation.x = stripEase * 0.45;

      bodyUniforms.uTilt.value.set(s.currentTiltX, s.currentTiltY);
      bodyUniforms.uTime.value = elapsed;
      bodyUniforms.uTearProgress.value = s.tearProgress;
      bodyUniforms.uOpacity.value = packOpacity;

      stripUniforms.uTilt.value.set(s.currentTiltX, s.currentTiltY);
      stripUniforms.uTime.value = elapsed;
      stripUniforms.uTearProgress.value = s.tearProgress;
      stripUniforms.uOpacity.value = Math.max(0, 1 - stripEase * 1.35);

      const cardOpacity =
        s.stage === 'sealed' || s.stage === 'tearing'
          ? Math.max(0, (s.tearProgress - 0.15) * 1.2)
          : 1;
      cardHandle.cardGroup.visible = cardOpacity > 0.01;
      cardHandle.shadowMesh.visible = s.stage === 'revealed' || s.revealProgress > 0.25;

      const flipArc = Math.sin(s.flipCurrent * Math.PI);
      const flipSign = s.flipCurrent > 0.5 ? -1 : 1;
      const cardScale = 0.88 + 0.15 * revEase;

      cardHandle.cardGroup.scale.setScalar(cardScale);
      const riseArc = Math.sin(Math.min(1, s.revealProgress * 1.35) * Math.PI) * 0.85;
      cardHandle.cardGroup.position.y =
        -0.35 * (1 - revEase) +
        riseArc * (1 - revEase * 0.75) +
        Math.sin(elapsed * 1.3) * 0.03 * revEase;
      cardHandle.cardGroup.position.z =
        -0.25 * (1 - revEase) + flipArc * 0.65 + s.hoverCurrent * 0.12 * revEase;

      cardHandle.cardGroup.rotation.y =
        s.flipCurrent * Math.PI + s.currentTiltX * 0.38 * flipSign * (0.35 + 0.65 * revEase);
      cardHandle.cardGroup.rotation.x = -s.currentTiltY * 0.34 * (0.35 + 0.65 * revEase);
      cardHandle.cardGroup.rotation.z = -s.currentTiltX * 0.03 * flipSign * revEase;

      cardHandle.shadowMesh.position.x = -s.currentTiltX * 0.18;
      cardHandle.shadowMesh.position.y = -0.10 - s.currentTiltY * 0.12;
      const shadowScale = 1 + flipArc * 0.12;
      cardHandle.shadowMesh.scale.set(
        shadowScale * (0.35 + 0.65 * Math.abs(Math.cos(s.flipCurrent * Math.PI))),
        shadowScale,
        1
      );

      cardHandle.update({
        tiltX: s.currentTiltX,
        tiltY: s.currentTiltY,
        time: elapsed,
        hover: s.hoverCurrent,
        opacity: cardOpacity,
      });

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      packGeo.dispose();
      packBodyMat.dispose();
      packStripMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      backTex.dispose();
      cardHandle.dispose();
      cardHandleRef.current = null;
      disposeRendererTextures(renderer);
      renderer.dispose();
    };
    // 仅在组件挂载时初始化 WebGL 场景，卡牌切换通过 cardHandle.setCardConfig 无缝更新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateTiltFromPointer = (clientX: number, clientY: number, rect: DOMRect) => {
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    stateRef.current.targetTiltX = Math.max(-1, Math.min(1, nx));
    stateRef.current.targetTiltY = Math.max(-1, Math.min(1, ny));
  };

  const hintText =
    packState === 'sealed'
      ? '横向滑动撕开铝箔卡包，或点击底部 Play 自动拆包（每次 Reset 轮换稀有度）'
      : packState === 'tearing' || packState === 'revealing'
        ? '正在拆开限定卡包…'
        : isFlipped
          ? `${activeCard.rarity} ${activeCard.rarityTitle} · 背面凹雕纹理 · 点击翻回正面`
          : `恭喜抽出 [${activeCard.rarity} · ${activeCard.rarityTitle}] ${activeCard.name} · 点击翻转或 Reset 再抽`;

  return (
    <div ref={containerRef} className="stage-container">
      <div className="stage-hint">
        <span className="stage-hint-dot" aria-hidden="true" />
        <span>{hintText}</span>
      </div>

      <canvas ref={canvasRef} className="webgl-canvas" />

      <div
        role="button"
        tabIndex={0}
        aria-label={packState === 'revealed' ? `翻转 ${activeCard.name}` : '横向拖动撕开卡包'}
        className={`pack-hit-layer ${packState === 'revealed' ? 'revealed' : 'sealed'}`}
        onPointerEnter={() => {
          stateRef.current.hoverTarget = 1;
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const s = stateRef.current;
          s.pointerDownX = e.clientX;
          s.pointerDownY = e.clientY;
          updateTiltFromPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());

          if (s.stage === 'sealed' || s.stage === 'tearing') {
            s.isDraggingTear = true;
            s.autoPlaying = false;
            s.dragStartX = e.clientX;
            s.dragStartProgress = s.tearTarget;
          }
        }}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const s = stateRef.current;
          s.hoverTarget = 1;
          updateTiltFromPointer(e.clientX, e.clientY, rect);

          if (s.isDraggingTear && (s.stage === 'sealed' || s.stage === 'tearing')) {
            const deltaX = Math.abs(e.clientX - s.dragStartX);
            const nextProgress = Math.min(1, s.dragStartProgress + deltaX / (rect.width * 0.72));
            s.tearTarget = nextProgress;
            if (nextProgress > 0.04 && s.stage === 'sealed') {
              syncStage('tearing');
            }
            if (nextProgress >= 0.65) {
              s.isDraggingTear = false;
              s.tearTarget = 1;
              syncStage('revealing');
            }
          }
        }}
        onPointerUp={(e) => {
          const s = stateRef.current;
          const dist = Math.hypot(e.clientX - s.pointerDownX, e.clientY - s.pointerDownY);

          if (s.isDraggingTear) {
            s.isDraggingTear = false;
            if (s.tearTarget < 0.65 && s.stage === 'tearing') {
              s.tearTarget = 0;
              syncStage('sealed');
            }
            return;
          }

          if (s.stage === 'revealed' && dist < 10) {
            setIsFlipped((prev) => !prev);
          }
        }}
        onPointerLeave={() => {
          const s = stateRef.current;
          s.hoverTarget = 0;
          s.targetTiltX = 0;
          s.targetTiltY = 0;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (stateRef.current.stage === 'sealed') {
              stateRef.current.autoPlaying = true;
              syncStage('tearing');
            } else if (stateRef.current.stage === 'revealed') {
              setIsFlipped((prev) => !prev);
            }
          }
        }}
      />

      {packState === 'sealed' && (
        <div className="pack-tear-badge" aria-hidden="true">
          ← 向右滑动撕开卡包 →
        </div>
      )}
    </div>
  );
}
