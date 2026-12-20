import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CardRarity, ParallaxCardConfig } from '../types/card';
import {
  createParallaxCardMesh,
  disposeRendererTextures,
  type ParallaxCardHandle,
} from '../utils/create-card-mesh';

interface ParallaxCardStageProps {
  /** 全量卡牌列表 */
  cards: ParallaxCardConfig[];
}

type FilterKey = 'ALL' | CardRarity;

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

const FILTER_OPTIONS: Array<{ key: FilterKey; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'UR', label: 'UR 黑金' },
  { key: 'SSR', label: 'SSR 炫彩' },
  { key: 'SR', label: 'SR 粉金' },
  { key: 'R', label: 'R 银翠' },
];

/**
 * 多卡全息视差展示舞台（支持 14 张职业图鉴同屏滚动渲染与稀有度筛选）
 * 仅对当前处于可视窗口内的卡片执行 WebGL 渲染，兼顾极致画质与 60fps 流畅度
 */
export function ParallaxCardStage({ cards }: ParallaxCardStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewportMapRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const [rarityFilter, setRarityFilter] = useState<FilterKey>('ALL');
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});

  const visibleCards = useMemo(() => {
    if (rarityFilter === 'ALL') return cards;
    return cards.filter((c) => c.rarity === rarityFilter);
  }, [cards, rarityFilter]);

  const visibleIdSetRef = useRef<Set<string>>(new Set(visibleCards.map((c) => c.id)));
  useEffect(() => {
    visibleIdSetRef.current = new Set(visibleCards.map((c) => c.id));
  }, [visibleCards]);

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
      const activeIds = visibleIdSetRef.current;

      renderer.setScissorTest(false);
      renderer.clear();
      renderer.setScissorTest(true);

      items.forEach((item, index) => {
        if (!activeIds.has(item.card.id)) return;
        const el = viewportMapRef.current.get(item.card.id);
        if (!el) return;

        const rect = el.getBoundingClientRect();
        // 视口裁剪：仅渲染可见区域内的卡片
        if (
          rect.bottom < -40 ||
          rect.top > canvasHeight + 40 ||
          rect.width <= 0 ||
          rect.height <= 0
        ) {
          return;
        }

        const state = getRuntime(item.card.id);
        const phase = index * 0.85;
        const idleX = Math.sin(elapsed * 0.85 + phase) * 0.13 * (1 - state.hoverCurrent);
        const idleY = Math.cos(elapsed * 0.65 + phase) * 0.09 * (1 - state.hoverCurrent);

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
      disposeRendererTextures(renderer);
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
    <div className="stage-container stage-grid-mode">
      <div className="top-filter-bar" role="tablist" aria-label="按稀有度筛选卡牌">
        {FILTER_OPTIONS.map((opt) => {
          const count =
            opt.key === 'ALL'
              ? cards.length
              : cards.filter((c) => c.rarity === opt.key).length;
          return (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={rarityFilter === opt.key}
              className={`filter-chip ${rarityFilter === opt.key ? 'active' : ''}`}
              onClick={() => setRarityFilter(opt.key)}
            >
              <span>{opt.label}</span>
              <span className="filter-chip-count">{count}</span>
            </button>
          );
        })}
      </div>

      <canvas ref={canvasRef} className="webgl-canvas" />

      <section className="cards-grid" aria-label="豆豆职业全息视差卡牌图鉴">
        {visibleCards.map((card) => {
          const isFlipped = Boolean(flippedMap[card.id]);
          return (
            <div key={card.id} className="card-slot-wrapper">
              <div
                ref={(el) => {
                  if (el) {
                    viewportMapRef.current.set(card.id, el);
                  } else {
                    viewportMapRef.current.delete(card.id);
                  }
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
