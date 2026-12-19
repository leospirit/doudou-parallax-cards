/**
 * 全息视差卡牌 GLSL 着色器（五层 3D 立体景深盒 Diorama 版）
 *
 * 视觉层次（从深到浅）：
 * 1. 深邃背景与 3 层纵深光环隧道（CARD_BG_FRAGMENT_SHADER）：
 *    背景与多层几何圆环按不同深度系数大幅反向位移，营造“透过窗口望进 3D 空间”的纵深感，
 *    同时投射与人物明显分离的悬空动态阴影。
 * 2. 中景悬浮星芒层（CARD_MID_FRAGMENT_SHADER）：浮于背景之前、人物之后。
 * 3. 前景锐利立体人物层（CARD_CHAR_FRAGMENT_SHADER）：
 *    保持原画 100% 锐利不变形，在物理 Z 轴向前悬浮，并叠加 3D 侧壁厚度挤出与
 *    随鼠标左右移动而强烈变化的迎光轮廓高光（Rim Light）和立体扫光。
 * 4. 最前景画框与玻璃全息反光层（CARD_FRAME_FRAGMENT_SHADER）：
 *    浮在人物最前方，形成“画框压前、人物悬空、景深向后延伸”的强烈立体对比。
 */

export const CARD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * 1. 深邃背景 + 3 层纵深立体隧道 + 动态悬空阴影 + 稀有度全息底纹
 */
export const CARD_BG_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uBgTex;
  uniform sampler2D uZonesTex;
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uHover;
  uniform float uRarity;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  // 绘制随鼠标左右移动产生强烈透视错位的 3 层纵深几何隧道圆环
  float depthTunnelRings(vec2 uv, vec2 tilt, float rarity) {
    float acc = 0.0;
    vec2 center = vec2(0.5, 0.46);
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      // 越深（fi 越大）偏移量越大，形成肉眼极易察觉的 3D 隧道透视
      float depthFactor = 0.032 + fi * 0.026;
      vec2 p = (uv - center - tilt * depthFactor) * vec2(1.0, 1.29);
      float targetR = 0.44 - fi * 0.088;
      float ring = smoothstep(0.008, 0.001, abs(length(p) - targetR));
      // UR/SSR 隧道更清晰锐利
      acc += ring * (0.28 + 0.14 * (3.0 - fi)) * (rarity > 1.5 ? 1.25 : 0.85);
    }
    return acc;
  }

  float floatingMotes(vec2 uv, float time, vec2 tilt, int count) {
    float glow = 0.0;
    for (int i = 0; i < 14; i++) {
      if (i >= count) break;
      float fi = float(i);
      vec2 seed = vec2(fi * 1.37 + 0.21, fi * 2.13 + 0.73);
      vec2 pos = vec2(
        fract(hash21(seed) + sin(time * (0.25 + fi * 0.03) + fi) * 0.07),
        fract(hash21(seed + 4.1) + time * (0.04 + fi * 0.005))
      );
      // 深处粒子随鼠标大幅反向偏移
      pos += tilt * (0.04 + 0.008 * fi);
      float d = length((uv - pos) * vec2(1.0, 1.29));
      float pulse = 0.55 + 0.45 * sin(time * 2.5 + fi * 1.9);
      glow += smoothstep(0.026, 0.0, d) * pulse * 0.58;
    }
    return glow;
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float sdf = sdRoundedBox(centered, vec2(0.495, 0.495), 0.056);
    float cardAlpha = 1.0 - smoothstep(-0.003, 0.003, sdf);
    if (cardAlpha < 0.005) discard;

    // 1. 远景背景大幅反向位移（放大 1.24 倍留足安全边距，左右滑动时空间感极强）
    vec2 bgUv = clamp((vUv - 0.5) / 1.24 + 0.5 + uTilt * 0.095, 0.002, 0.998);
    vec3 color = texture2D(uBgTex, bgUv).rgb;

    // 2. 叠加 3D 纵深光环隧道（鼠标左右移动时像向立体盒子深处看去）
    float tunnel = depthTunnelRings(vUv, uTilt, uRarity);
    vec3 tunnelCol = vec3(0.45, 0.78, 0.42);
    if (uRarity > 2.5) {
      tunnelCol = vec3(1.0, 0.84, 0.36);
    } else if (uRarity > 1.5) {
      tunnelCol = mix(vec3(0.42, 0.92, 1.0), vec3(0.84, 0.52, 1.0), vUv.y);
    } else if (uRarity > 0.5) {
      tunnelCol = vec3(0.98, 0.56, 0.66);
    }
    color = mix(color, tunnelCol, clamp(tunnel * 0.48, 0.0, 0.65));

    // 3. 强烈分离的人物悬空投射阴影（阴影在背景层大幅反向偏移，让前景人物像浮在半空！）
    vec2 shadowUv = clamp((vUv - 0.5) / 1.03 + 0.5 + uTilt * 0.088 + vec2(0.014, -0.024), 0.002, 0.998);
    float shadowMask = texture2D(uZonesTex, shadowUv).r;
    float shadowBlur =
      texture2D(uZonesTex, clamp(shadowUv + vec2(0.012, 0.0), 0.002, 0.998)).r +
      texture2D(uZonesTex, clamp(shadowUv - vec2(0.012, 0.0), 0.002, 0.998)).r +
      texture2D(uZonesTex, clamp(shadowUv + vec2(0.0, 0.012), 0.002, 0.998)).r +
      texture2D(uZonesTex, clamp(shadowUv - vec2(0.0, 0.012), 0.002, 0.998)).r;
    float softShadow = (shadowMask * 0.4 + shadowBlur * 0.15);
    float shadowDepth = uRarity > 1.5 ? 0.55 : 0.28;
    color = mix(color, color * vec3(0.28, 0.36, 0.34), softShadow * shadowDepth);

    // 4. 稀有度专属全息材质与粒子
    float tiltMag = length(uTilt);
    float sheenCoord = dot(centered, normalize(uTilt + vec2(0.35, 0.65))) * 2.2 + dot(uTilt, vec2(1.7, -1.3));
    vec2 fleckGrid = floor((vUv + uTilt * 0.03) * vec2(135.0, 175.0));
    float fleckRand = hash21(fleckGrid);
    float fleckSparkle = smoothstep(0.91, 0.995, sin(fleckRand * 45.0 + dot(uTilt, vec2(16.0, 12.0)) + uTime * 1.0) * 0.5 + 0.5);

    if (uRarity < 0.5) {
      // R · 典藏银翠
      float silkBand = exp(-pow(sin(sheenCoord * 1.9 + uTime * 0.2) * 2.3, 2.0));
      color += vec3(0.90, 0.98, 0.94) * silkBand * (0.14 + 0.20 * tiltMag + 0.08 * uHover);
      color += vec3(0.96, 1.0, 0.96) * fleckSparkle * (0.18 + 0.24 * tiltMag);
      color += vec3(0.84, 1.0, 0.78) * floatingMotes(vUv, uTime, uTilt, 6) * 0.6;
    } else if (uRarity < 1.5) {
      // SR · 霞光粉金
      float roseBand = exp(-pow(sin(sheenCoord * 2.2 + uTime * 0.26) * 2.0, 2.0));
      vec3 roseGold = mix(vec3(1.0, 0.66, 0.78), vec3(1.0, 0.88, 0.60), sin(sheenCoord * 1.6 + 0.8) * 0.5 + 0.5);
      color += roseGold * roseBand * (0.22 + 0.26 * tiltMag + 0.10 * uHover);
      color += mix(vec3(1.0, 0.94, 0.86), roseGold, 0.58) * fleckSparkle * (0.32 + 0.38 * tiltMag);
      color += vec3(1.0, 0.84, 0.76) * floatingMotes(vUv, uTime, uTilt, 9) * 0.8;
    } else if (uRarity < 2.5) {
      // SSR · 炫彩全息
      float wave = sin(centered.x * 9.0 + centered.y * 7.0 + dot(uTilt, vec2(5.5, -4.2)) + uTime * 0.8);
      float holoBand = exp(-pow(sin(sheenCoord * 2.7 + wave * 0.35) * 1.85, 2.0));
      vec3 prism = rainbow(sheenCoord * 0.65 + wave * 0.14 + tiltMag * 0.8);
      color += prism * holoBand * (0.36 + 0.38 * tiltMag + 0.14 * uHover);
      color += mix(vec3(1.0), prism, 0.72) * fleckSparkle * (0.50 + 0.45 * tiltMag);
      color += mix(vec3(0.55, 0.95, 1.0), vec3(0.88, 0.65, 1.0), sin(vUv.y * 5.0) * 0.5 + 0.5) * floatingMotes(vUv, uTime, uTilt, 12);
    } else {
      // UR · 黑金秘境
      float goldWave = sin(centered.x * 11.0 - centered.y * 9.0 + dot(uTilt, vec2(6.5, -5.0)) + uTime * 0.9);
      float moltenBand = exp(-pow(sin(sheenCoord * 2.4 + goldWave * 0.4) * 2.0, 2.0));
      vec3 goldRich = mix(vec3(0.95, 0.72, 0.24), vec3(1.0, 0.95, 0.68), moltenBand);
      color += goldRich * moltenBand * (0.36 + 0.40 * tiltMag + 0.16 * uHover);
      color += vec3(1.0, 0.92, 0.62) * fleckSparkle * (0.56 + 0.48 * tiltMag);
      color += vec3(1.0, 0.86, 0.42) * floatingMotes(vUv, uTime, uTilt, 14) * 1.2;
    }

    // 四周微暗箱体内壁阴影（Inset Box Vignette），强化“盒内深邃空间”感
    float innerVignette = smoothstep(-0.18, -0.005, sdf);
    color *= mix(1.0, uRarity > 1.5 ? 0.62 : 0.86, innerVignette * 0.75);

    gl_FragColor = vec4(color, cardAlpha * uOpacity);
  }
`;

/**
 * 2. 中景悬浮星芒/晶体层
 */
export const CARD_MID_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uMidTex;
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uRarity;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    float cardSdf = sdRoundedBox(vUv - 0.5, vec2(0.49, 0.49), 0.055);
    float cardClip = 1.0 - smoothstep(-0.004, 0.002, cardSdf);
    if (cardClip < 0.01) discard;

    vec2 midUv = clamp((vUv - 0.5) / 1.08 + 0.5 + uTilt * 0.024, 0.002, 0.998);
    vec4 mid = texture2D(uMidTex, midUv);
    if (mid.a < 0.01) discard;

    float twinkle = 0.80 + 0.28 * sin(uTime * 2.6 + vUv.x * 12.0 + vUv.y * 9.0 + uTilt.x * 4.5);
    vec3 col = mid.rgb * twinkle;
    if (uRarity > 2.5) {
      col += vec3(0.28, 0.20, 0.04) * twinkle;
    }

    gl_FragColor = vec4(col, mid.a * cardClip * uOpacity);
  }
`;

/**
 * 3. 前景锐利 3D 立体人物层（无形变 + 3D 立体立牌厚边 + 强烈左右动态体积高光与轮廓光）
 */
export const CARD_CHAR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uFgTex;
  uniform sampler2D uZonesTex;
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uRarity;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  void main() {
    float cardSdf = sdRoundedBox(vUv - 0.5, vec2(0.49, 0.49), 0.055);
    float cardClip = 1.0 - smoothstep(-0.004, 0.002, cardSdf);
    if (cardClip < 0.01) discard;

    // 人物向与背景相反方向干脆位移（无拉伸变形，100% 锐利）
    vec2 uv = clamp((vUv - 0.5) / 1.03 + 0.5 - uTilt * 0.042, 0.002, 0.998);
    vec4 fg = texture2D(uFgTex, uv);
    vec3 zones = texture2D(uZonesTex, uv).rgb;

    // 3D 立体立牌侧壁厚度（沿倾斜反方向挤出 5 层锐利厚度边，左右转动时像一块浮雕亚克力立牌！）
    float extrudeAlpha = 0.0;
    float extrudeShade = 0.0;
    if (fg.a < 0.92) {
      vec2 stepDir = uTilt * 0.0052;
      for (int i = 1; i <= 5; i++) {
        float fi = float(i);
        float a = texture2D(uFgTex, clamp(uv + stepDir * fi, 0.002, 0.998)).a;
        if (a > extrudeAlpha) {
          extrudeAlpha = a;
          extrudeShade = 1.0 - fi / 6.0;
        }
      }
      extrudeAlpha *= (1.0 - fg.a);
    }

    float finalAlpha = max(fg.a, extrudeAlpha);
    if (finalAlpha < 0.01) discard;

    // 从高度场梯度计算圆润表面法线，驱动左右转动时的立体光影变化（不扭曲纹理坐标）
    float eps = 0.008;
    float hL = texture2D(uZonesTex, clamp(uv - vec2(eps, 0.0), 0.002, 0.998)).g;
    float hR = texture2D(uZonesTex, clamp(uv + vec2(eps, 0.0), 0.002, 0.998)).g;
    float hD = texture2D(uZonesTex, clamp(uv - vec2(0.0, eps), 0.002, 0.998)).g;
    float hU = texture2D(uZonesTex, clamp(uv + vec2(0.0, eps), 0.002, 0.998)).g;
    vec3 normal = normalize(vec3((hL - hR) * 4.5, (hD - hU) * 4.5, 0.78));

    // 主光源随鼠标左右移动大幅扫过角色圆润表面
    vec3 lightDir = normalize(vec3(-uTilt.x * 1.45 + 0.15, -uTilt.y * 1.05 + 0.28, 0.95));
    vec3 viewDir = normalize(vec3(uTilt.x * 0.55, uTilt.y * 0.45, 1.0));
    vec3 halfVec = normalize(lightDir + viewDir);

    float ndl = dot(normal, lightDir);
    // 明显的左右体积光影明暗过渡（圆头一侧提亮、另一侧微暗）
    float shading = 0.85 + 0.28 * clamp(ndl, -0.45, 1.0);
    float spec = pow(max(dot(normal, halfVec), 0.0), 14.0) * (0.14 + 0.24 * length(uTilt));

    // 鲜明的迎光侧菲涅尔轮廓光（鼠标往左移亮左边、往右移亮右边）
    float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 2.2);
    float sideBoost = smoothstep(-0.15, 0.85, dot(normal.xy, normalize(-uTilt + vec2(0.0001))));

    vec3 rimTint = vec3(0.95, 1.0, 0.92);
    vec3 sideWallCol = vec3(0.18, 0.34, 0.16);
    if (uRarity > 2.5) {
      rimTint = vec3(1.0, 0.90, 0.46);
      sideWallCol = vec3(0.62, 0.46, 0.14); // UR 鎏金立体厚边
    } else if (uRarity > 1.5) {
      rimTint = rainbow(dot(uv, vec2(1.1, 0.8)) + uTime * 0.18 + uTilt.x * 0.5);
      sideWallCol = vec3(0.24, 0.44, 0.72); // SSR 极光蓝厚边
    } else if (uRarity > 0.5) {
      rimTint = vec3(1.0, 0.80, 0.86);
      sideWallCol = vec3(0.68, 0.34, 0.42); // SR 玫瑰金厚边
    }

    vec3 fgCol = fg.rgb * shading;
    fgCol += vec3(1.0, 0.99, 0.94) * spec * zones.g;
    fgCol += rimTint * (fresnel * 0.38 + zones.b * 0.26) * (0.25 + 0.75 * sideBoost) * (0.35 + 0.65 * length(uTilt));

    vec3 extrudeCol = sideWallCol * (0.55 + 0.45 * extrudeShade);
    vec3 outCol = mix(extrudeCol, fgCol, fg.a);

    gl_FragColor = vec4(outCol, finalAlpha * cardClip * uOpacity);
  }
`;

/**
 * 4. 最前景悬浮画框 & 玻璃扫光层（压在人物前方，形成强烈的“景深盒窗口”层次）
 */
export const CARD_FRAME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uRarity;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float sdf = sdRoundedBox(centered, vec2(0.495, 0.495), 0.056);
    float cardAlpha = 1.0 - smoothstep(-0.003, 0.003, sdf);
    if (cardAlpha < 0.005) discard;

    float tiltMag = length(uTilt);
    float rimAngle = atan(centered.y, centered.x) / 6.28318 + dot(uTilt, vec2(0.55, -0.45)) + uTime * 0.08;

    // 稀有度专属立体金属外框
    vec3 rimColor = mix(vec3(0.82, 0.94, 0.86), rainbow(rimAngle), 0.42);
    if (uRarity > 2.5) {
      rimColor = mix(vec3(0.84, 0.60, 0.16), vec3(1.0, 0.96, 0.68), sin(rimAngle * 12.566) * 0.5 + 0.5);
    } else if (uRarity > 1.5) {
      rimColor = rainbow(rimAngle);
    } else if (uRarity > 0.5) {
      rimColor = mix(vec3(1.0, 0.70, 0.78), vec3(1.0, 0.88, 0.58), sin(rimAngle * 6.28318) * 0.5 + 0.5);
    }

    float rimWidth = uRarity > 1.5 ? -0.026 : -0.020;
    float rimMask = smoothstep(rimWidth, -0.004, sdf) * (1.0 - smoothstep(-0.002, 0.002, sdf));

    // 最表层通透玻璃斜扫高光（掠过人物和边框上方）
    vec2 glarePos = vec2(0.5) - uTilt * 0.62;
    float glare = smoothstep(0.52, 0.0, length((vUv - glarePos) * vec2(1.0, 1.28))) * (0.07 + 0.13 * tiltMag);

    // 细斜线镜面高光带
    float diag = dot(centered, normalize(vec2(0.7, 0.7))) + dot(uTilt, vec2(0.35, -0.25));
    float glassBar = exp(-pow((diag - 0.05) * 9.5, 2.0)) * (0.08 + 0.14 * tiltMag);

    vec3 col = rimColor * rimMask + vec3(1.0, 0.99, 0.96) * (glare + glassBar);
    float outAlpha = clamp(rimMask * (0.82 + 0.18 * tiltMag) + glare + glassBar, 0.0, 1.0) * cardAlpha * uOpacity;

    if (outAlpha < 0.004) discard;
    gl_FragColor = vec4(col / max(outAlpha, 0.001) * outAlpha, outAlpha);
  }
`;

export const CARD_BACK_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uBackTex;
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uHover;
  uniform float uRarity;

  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 centered = vUv - 0.5;
    float sdf = sdRoundedBox(centered, vec2(0.495, 0.495), 0.056);
    float cardAlpha = 1.0 - smoothstep(-0.003, 0.003, sdf);
    if (cardAlpha < 0.005) discard;

    float centerRegion = smoothstep(0.38, 0.14, length((vUv - vec2(0.5, 0.51)) * vec2(1.25, 0.92)));
    vec2 recessedUv = clamp((vUv - 0.5) / 1.03 + 0.5 + uTilt * (0.022 * centerRegion - 0.006), 0.002, 0.998);
    vec3 texCol = texture2D(uBackTex, recessedUv).rgb;

    float lum = dot(texCol, vec3(0.299, 0.587, 0.114));
    float warmth = clamp((texCol.r - texCol.b) * 2.4, 0.0, 1.0);
    float goldMask = smoothstep(0.32, 0.68, lum) * smoothstep(0.18, 0.55, warmth);

    float tiltMag = length(uTilt);
    float sweepCoord = dot(centered, normalize(uTilt + vec2(0.4, 0.7))) * 2.6 + dot(uTilt, vec2(1.8, -1.4));
    float goldSweep = exp(-pow(sin(sweepCoord * 1.85 + uTime * 0.22) * 2.3, 2.0));
    float fineSparkle = smoothstep(0.90, 0.99, sin(hash21(floor(vUv * vec2(170.0, 220.0))) * 40.0 + dot(uTilt, vec2(13.0, 10.0))) * 0.5 + 0.5);

    vec3 color = texCol;

    vec3 foilHighlight = vec3(1.0, 0.93, 0.72);
    if (uRarity > 2.5) {
      color *= mix(vec3(0.68, 0.70, 0.66), vec3(1.18, 1.08, 0.86), goldMask);
      foilHighlight = vec3(1.0, 0.90, 0.48);
    } else if (uRarity > 1.5) {
      foilHighlight = mix(vec3(1.0, 0.94, 0.76), rainbow(sweepCoord * 0.45 + uTilt.x * 0.5), 0.55);
    } else if (uRarity > 0.5) {
      foilHighlight = vec3(1.0, 0.84, 0.82);
    }

    color += foilHighlight * goldMask * (0.16 + 0.46 * goldSweep + 0.24 * tiltMag);
    color += foilHighlight * goldMask * fineSparkle * (0.22 + 0.32 * tiltMag);

    float embossLight = dot(uTilt, vec2(0.75, -0.75)) * 0.12 * centerRegion;
    color *= (1.0 + embossLight * (0.5 - lum));

    vec2 glarePos = vec2(0.5) - uTilt * 0.5;
    float sheen = smoothstep(0.65, 0.0, length((vUv - glarePos) * vec2(1.0, 1.28)));
    color += vec3(0.84, 0.96, 0.88) * sheen * (0.06 + 0.10 * tiltMag + 0.04 * uHover);

    float rimMask = smoothstep(-0.022, -0.003, sdf) * (1.0 - smoothstep(-0.002, 0.002, sdf));
    vec3 rimCol = mix(foilHighlight, rainbow(atan(centered.y, centered.x) / 6.28318 + uTilt.x * 0.4), uRarity > 1.5 ? 0.45 : 0.2);
    color = mix(color, rimCol, rimMask * (0.56 + 0.30 * tiltMag));

    gl_FragColor = vec4(color, cardAlpha * uOpacity);
  }
`;

export const SHADOW_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uOpacity;
  varying vec2 vUv;

  float sdRoundedBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
  }

  void main() {
    vec2 p = vUv - 0.5;
    float d = sdRoundedBox(p, vec2(0.32, 0.34), 0.06);
    float edgeFade = smoothstep(0.5, 0.36, abs(p.x)) * smoothstep(0.5, 0.36, abs(p.y));
    float alpha = exp(-max(d, 0.0) * 14.5) * 0.22 * edgeFade * uOpacity;
    gl_FragColor = vec4(0.05, 0.13, 0.14, alpha);
  }
`;
