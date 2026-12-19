import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ParallaxCardConfig } from '../types/card';
import { createParallaxCardMesh, type ParallaxCardHandle } from '../utils/create-card-mesh';

interface ParallaxCardStageProps {
  /** 要展示的卡牌列表（支持任意数量，同屏共享单个 WebGL 画布） */
  cards: ParallaxCardConfig[];
}

interface CardSlotRuntime {
  targetTiltX: number;
  targetTiltY: number;
  currentTiltX: number;
  currentTiltY: number;
  hoverTarget: number;
  hoverCurrent: number;
  flipTarget: number;
  flipCurrent: number;
  isPointerDown: boolean;
  downX: number;
  downY: number;
}

/**
 * 多卡全息视差展示舞台
 * 使用单个 WebGLRenderer + Scissor 视口裁剪，为每张卡提供独立正视透视相机与 3D 浮雕渲染
 */
export function ParallaxCardStage({ cards }: ParallaxCardStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});

  // 每张卡的实时动画状态，避免每帧触发 React 重渲染
  const runtimeRef = useRef<Record<string, CardSlotRuntime>>({});

  const getRuntime = (id: string): CardSlotRuntime => {
    if (!runtimeRef.current[id]) {
      runtimeRef.current[id] = {
        targetTiltX: 0,
        targetTiltY: 0,
        currentTiltX: 0,
        currentTiltY: 0,
        hoverTarget: 0,
        hoverCurrent: 0,
        flipTarget: 0,
        flipCurrent: 0,
        isPointerDown: false,
        downX: 0,
        downY: 0,
      };
    }
    return runtimeRef.current[id];
  };

  useEffect(() => {
    cards.forEach((card) => {
      getRuntime(card.id).flipTarget = flippedMap[card.id] ? 1 : 0;
    });
  }, [cards, flippedMap]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setScissorTest(true);

    // 为每张卡创建独立微场景与正视透视相机，保证每张卡的 3D 浮雕与视差视角都精准居中
    const items: Array<{
      card: ParallaxCardConfig;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      handle: ParallaxCardHandle;
    }> = cards.map((card) => {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(34, 100 / 136, 0.1, 30);
      camera.position.set(0, 0, 6.2);
      const handle = createParallaxCardMesh(card, renderer, 2.32);
      scene.add(handle.shadowMesh);
      scene.add(handle.cardGroup);
      return { card, scene, camera, handle };
    });

    const handleResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
    };
    handleResize();
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const canvasHeight = window.innerHeight;

      // 清空全画布
      renderer.setScissorTest(false);
      renderer.clear();
      renderer.setScissorTest(true);

      items.forEach((item, index) => {
        const el = viewportRefs.current[index];
        if (!el) return;

        const rect = el.getBoundingClientRect();
        // 跳过滚出可视区域的卡片
        if (
          rect.bottom < 0 ||
          rect.top > canvasHeight ||
          rect.width <= 0 ||
          rect.height <= 0
        ) {
          return;
        }

        const state = getRuntime(item.card.id);
        // 每张卡错开相位微晃，整排浏览时流光自然律动
        const phase = index * 1.15;
        const idleX = Math.sin(elapsed * 0.85 + phase) * 0.14 * (1 - state.hoverCurrent);
        const idleY = Math.cos(elapsed * 0.65 + phase) * 0.10 * (1 - state.hoverCurrent);

        state.currentTiltX += (state.targetTiltX + idleX - state.currentTiltX) * 0.12;
        state.currentTiltY += (state.targetTiltY + idleY - state.currentTiltY) * 0.12;
        state.hoverCurrent += (state.hoverTarget - state.hoverCurrent) * 0.11;
        state.flipCurrent += (state.flipTarget - state.flipCurrent) * 0.095;

        const flipArc = Math.sin(state.flipCurrent * Math.PI);
        const maxTiltRad = 0.40;
        const flipSign = state.flipCurrent > 0.5 ? -1 : 1;

        item.handle.cardGroup.rotation.y =
          state.flipCurrent * Math.PI + state.currentTiltX * maxTiltRad * flipSign;
        item.handle.cardGroup.rotation.x = -state.currentTiltY * maxTiltRad * 0.88;
        item.handle.cardGroup.rotation.z = -state.currentTiltX * 0.032 * flipSign;

        item.handle.cardGroup.position.y = Math.sin(elapsed * 1.25 + phase) * 0.03 + flipArc * 0.05;
        item.handle.cardGroup.position.z = flipArc * 0.52 + state.hoverCurrent * 0.22;
        item.handle.cardGroup.scale.setScalar(1 + state.hoverCurrent * 0.045);

        item.handle.shadowMesh.position.x = -state.currentTiltX * 0.19;
        item.handle.shadowMesh.position.y = -0.10 - state.currentTiltY * 0.12;
        const shadowScale = 1 + flipArc * 0.1 + state.hoverCurrent * 0.04;
        item.handle.shadowMesh.scale.set(
          shadowScale * (0.35 + 0.65 * Math.abs(Math.cos(state.flipCurrent * Math.PI))),
          shadowScale,
          1
        );

        item.handle.update({
          tiltX: state.currentTiltX,
          tiltY: state.currentTiltY,
          time: elapsed + phase * 0.5,
          hover: state.hoverCurrent,
          opacity: 1,
        });

        // 将 DOM 盒坐标转换为 WebGL 底部原点坐标系
        const left = Math.floor(rect.left);
        const bottom = Math.floor(canvasHeight - rect.bottom);
        const width = Math.ceil(rect.width);
        const height = Math.ceil(rect.height);

        item.camera.aspect = width / height;
        item.camera.updateProjectionMatrix();

        renderer.setViewport(left, bottom, width, height);
        renderer.setScissor(left, bottom, width, height);
        renderer.render(item.scene, item.camera);
      });
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      items.forEach((item) => item.handle.dispose());
      renderer.dispose();
    };
  }, [cards]);

  const updateTiltFromPointer = (
    id: string,
    clientX: number,
    clientY: number,
    rect: DOMRect
  ) => {
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const state = getRuntime(id);
    state.targetTiltX = Math.max(-1, Math.min(1, nx));
    state.targetTiltY = Math.max(-1, Math.min(1, ny));
  };

  return (
    <div className="stage-container">
      <div className="stage-hint">
        <span className="stage-hint-dot" aria-hidden="true" />
        <span>4 种稀有度风格（R / SR / SSR / UR）· 左右移动感受 3D 人物立体浮雕 · 点击翻转卡背</span>
      </div>

      <canvas ref={canvasRef} className="webgl-canvas" />

      <section className="cards-grid" aria-label="豆豆全息视差卡牌列表">
        {cards.map((card, index) => {
          const isFlipped = Boolean(flippedMap[card.id]);
          return (
            <div key={card.id} className="card-slot-wrapper">
              <div
                ref={(el) => {
                  viewportRefs.current[index] = el;
                }}
                className="card-viewport-box"
              >
                <button
                  type="button"
                  className="card-hit-layer"
                  aria-label={`翻转 ${card.rarity} ${card.name}`}
                  aria-pressed={isFlipped}
                  onPointerEnter={() => {
                    getRuntime(card.id).hoverTarget = 1;
                  }}
                  onPointerMove={(e) => {
                    getRuntime(card.id).hoverTarget = 1;
                    updateTiltFromPointer(
                      card.id,
                      e.clientX,
                      e.clientY,
                      e.currentTarget.getBoundingClientRect()
                    );
                  }}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const state = getRuntime(card.id);
                    state.isPointerDown = true;
                    state.downX = e.clientX;
                    state.downY = e.clientY;
                    updateTiltFromPointer(
                      card.id,
                      e.clientX,
                      e.clientY,
                      e.currentTarget.getBoundingClientRect()
                    );
                  }}
                  onPointerUp={(e) => {
                    const state = getRuntime(card.id);
                    if (!state.isPointerDown) return;
                    state.isPointerDown = false;
                    const dist = Math.hypot(e.clientX - state.downX, e.clientY - state.downY);
                    if (dist < 10) {
                      setFlippedMap((prev) => ({
                        ...prev,
                        [card.id]: !prev[card.id],
                      }));
                    }
                  }}
                  onPointerLeave={() => {
                    const state = getRuntime(card.id);
                    state.isPointerDown = false;
                    state.hoverTarget = 0;
                    state.targetTiltX = 0;
                    state.targetTiltY = 0;
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFlippedMap((prev) => ({
                        ...prev,
                        [card.id]: !prev[card.id],
                      }));
                    }
                  }}
                />
              </div>

              <div className="card-meta">
                <div className="card-meta-row">
                  <span className={`rarity-pill rarity-${card.rarity}`}>{card.rarity}</span>
                  <span className="card-name">{card.name}</span>
                </div>
                <span className="card-subtitle">
                  {card.rarityTitle} · {card.subtitle}
                </span>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
