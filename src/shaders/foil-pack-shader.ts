/**
 * 铝箔卡包（Booster Pack）GLSL 着色器
 * 模拟：金属拉丝铝箔包身、上下锯齿压纹封口、充气立体光影、全息扫光与可撕开顶条。
 */

export const PACK_VERTEX_SHADER = /* glsl */ `
  uniform vec2 uTilt;
  uniform float uTearProgress;
  uniform float uIsTopStrip;

  varying vec2 vUv;
  varying float vPuff;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // 模拟充气铝箔袋中央微鼓的立体曲面（上下压纹封口处保持扁平）
    float edgeX = sin(uv.x * 3.14159265);
    float edgeY = smoothstep(0.06, 0.18, uv.y) * smoothstep(0.94, 0.82, uv.y);
    float puff = edgeX * edgeY * 0.12;
    pos.z += puff;
    vPuff = puff;

    // 顶部撕条在撕开过程中产生卷曲掀起的 3D 变形
    if (uIsTopStrip > 0.5 && uTearProgress > 0.001) {
      float stripFactor = smoothstep(0.0, 1.0, max(0.0, uTearProgress - (1.0 - uv.x) * 0.65));
      pos.y += stripFactor * 0.18 * (0.4 + uv.x * 0.6);
      pos.z += stripFactor * 0.35;
      pos.x += stripFactor * 0.12;
    }

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

export const PACK_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uBackTex;
  uniform vec2 uTilt;
  uniform float uTime;
  uniform float uTearY;
  uniform float uTearProgress;
  uniform float uIsTopStrip;
  uniform float uOpacity;

  varying vec2 vUv;
  varying float vPuff;

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  void main() {
    // 锯齿状上下铝箔封口边缘
    float tooth = abs(fract(vUv.x * 34.0) - 0.5) * 0.018;
    if (vUv.y < tooth || vUv.y > 1.0 - tooth) discard;

    // 撕口锯齿线
    float tearLine = uTearY + sin(vUv.x * 75.0) * 0.0035;
    if (uIsTopStrip > 0.5) {
      if (vUv.y < tearLine) discard;
    } else {
      if (vUv.y >= tearLine) discard;
    }

    // 上下金属压纹区（Crimped Foil Seals）
    float topCrimp = smoothstep(0.89, 0.91, vUv.y);
    float botCrimp = 1.0 - smoothstep(0.09, 0.11, vUv.y);
    float crimpArea = max(topCrimp, botCrimp);
    float crimpRibs = sin(vUv.x * 260.0) * 0.5 + 0.5;
    float crimpCross = sin(vUv.y * 160.0) * 0.5 + 0.5;
    float crimpPattern = mix(0.82, 1.18, crimpRibs * 0.7 + crimpCross * 0.3);

    // 铝箔包主体：深翡翠金属底 + 中央精致豆豆凹雕卡背纹样嵌入
    vec3 foilDark = vec3(0.07, 0.21, 0.15);
    vec3 foilMid = vec3(0.14, 0.34, 0.24);
    vec3 foilSilver = vec3(0.76, 0.85, 0.80);

    // 充气曲面高光带（模拟真实铝箔在灯光下的纵向镜面条带）
    float curvedNormX = (vUv.x - 0.5) * 2.0 + uTilt.x * 0.85;
    float specularRibbon = exp(-pow((curvedNormX - 0.12) * 3.2, 2.0)) * 0.42
                         + exp(-pow((curvedNormX + 0.45) * 5.0, 2.0)) * 0.22;

    // 精细拉丝金属纹理
    float brushed = (hash21(vec2(floor(vUv.x * 420.0), floor(vUv.y * 28.0))) - 0.5) * 0.04;

    // 将豆豆卡背纹样精致地压印在铝箔包中央区域
    vec2 artUv = (vUv - vec2(0.5, 0.46)) / vec2(0.76, 0.66) + 0.5;
    float inArt = step(0.0, artUv.x) * step(artUv.x, 1.0) * step(0.0, artUv.y) * step(artUv.y, 1.0);
    vec3 artTex = texture2D(uBackTex, clamp(artUv, 0.01, 0.99)).rgb;
    float artMask = smoothstep(0.0, 0.04, artUv.x) * smoothstep(1.0, 0.96, artUv.x)
                  * smoothstep(0.0, 0.04, artUv.y) * smoothstep(1.0, 0.96, artUv.y) * inArt;

    vec3 color = mix(foilDark, foilMid, 0.45 + vPuff * 3.5);
    color = mix(color, artTex * 1.08, artMask * 0.92);

    // 金属压纹封口着色（偏银金铝箔）
    vec3 sealCol = mix(foilMid * 0.9, foilSilver, 0.52) * crimpPattern;
    color = mix(color, sealCol, crimpArea);

    // 全息彩虹扫光（随鼠标倾斜和微动画流转）
    float holoCoord = dot(vUv - 0.5, normalize(uTilt + vec2(0.5, 0.6))) * 2.4 + dot(uTilt, vec2(1.6, -1.2)) + uTime * 0.16;
    float holoBand = exp(-pow(sin(holoCoord * 2.2) * 2.0, 2.0));
    vec3 holoCol = rainbow(holoCoord * 0.45 + 0.2);

    color += holoCol * holoBand * (0.14 + 0.16 * crimpArea + 0.14 * length(uTilt));
    color += vec3(0.96, 0.99, 0.97) * specularRibbon * (0.55 + 0.35 * crimpArea);
    color += brushed;

    // 撕口金色虚线与撕开瞬间高光闪烁
    float distToTear = abs(vUv.y - tearLine);
    float dash = step(0.45, fract(vUv.x * 26.0));
    float tearGuide = smoothstep(0.0055, 0.001, distToTear) * dash * (1.0 - step(uTearProgress, vUv.x));
    float tearGuideUnopened = smoothstep(0.005, 0.001, distToTear) * dash * step(uTearProgress, vUv.x);

    // 未撕开区域的引导金线（呼吸闪烁）
    float pulse = 0.65 + 0.35 * sin(uTime * 3.5 - vUv.x * 8.0);
    color = mix(color, vec3(1.0, 0.92, 0.66), tearGuideUnopened * 0.72 * pulse);

    // 撕裂前沿亮斑
    if (uTearProgress > 0.01 && uTearProgress < 0.99) {
      float sparkDist = length(vec2((vUv.x - uTearProgress) * 1.4, (vUv.y - tearLine) * 3.2));
      color += vec3(1.0, 0.96, 0.80) * smoothstep(0.08, 0.0, sparkDist) * 1.1;
      color += vec3(0.85, 0.95, 0.90) * tearGuide * 0.35;
    }

    // 边缘微暗增加铝箔体积感
    float edgeShade = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);
    color *= mix(0.74, 1.0, edgeShade);

    gl_FragColor = vec4(color, uOpacity);
  }
`;

/**
 * 撕开卡包瞬间的稀有度专属光影爆发着色器
 * 包含：撕口涌光、中心高能闪光、旋转放射圣光束（God Rays）、双层扩散冲击波与飞散星尘火花
 */
export const PACK_BURST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PACK_BURST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTearProgress;
  uniform float uBurst;
  uniform float uTime;
  uniform float uRarity;

  varying vec2 vUv;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  vec3 rainbow(float t) {
    return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  }

  void main() {
    // 将爆发中心对齐卡包撕口位置
    vec2 p = (vUv - vec2(0.5, 0.58)) * vec2(1.0, 1.0);
    float dist = length(p);
    float angle = atan(p.y, p.x);

    // 稀有度专属高饱和光色（针对纯白画布调优，保证爆发光束与冲击环清晰绚丽）
    vec3 primaryCol = vec3(0.22, 0.78, 0.44);
    vec3 secondaryCol = vec3(0.58, 0.96, 0.72);
    if (uRarity > 2.5) {
      // UR · 24K 炽烈黑金圣光
      primaryCol = vec3(0.96, 0.68, 0.12);
      secondaryCol = vec3(1.0, 0.90, 0.48);
    } else if (uRarity > 1.5) {
      // SSR · 极光虹彩棱镜圣光
      primaryCol = mix(vec3(0.24, 0.62, 1.0), rainbow(angle / 6.28318 + uTime * 0.4 + uBurst * 0.7), 0.72);
      secondaryCol = vec3(0.72, 0.48, 1.0);
    } else if (uRarity > 0.5) {
      // SR · 霞光粉金圣光
      primaryCol = vec3(0.98, 0.38, 0.58);
      secondaryCol = vec3(1.0, 0.76, 0.36);
    }

    vec3 totalLight = vec3(0.0);
    float totalAlpha = 0.0;

    // 1. 撕开过程中的缝隙涌光（横向光束随 uTearProgress 展开并变亮）
    if (uTearProgress > 0.02 && uBurst < 0.45) {
      float seamFade = (1.0 - smoothstep(0.08, 0.45, uBurst)) * smoothstep(0.02, 0.35, uTearProgress);
      float seamHalfW = 0.05 + 0.18 * uTearProgress;
      float seamX = smoothstep(seamHalfW, 0.0, abs(p.x - (uTearProgress - 0.5) * 0.14));
      float seamY = exp(-abs(p.y) * (20.0 - 10.0 * uTearProgress));
      float seamIntensity = seamX * seamY * seamFade;
      totalLight += mix(primaryCol, vec3(1.0, 0.98, 0.92), 0.45) * seamIntensity * 1.4;
      totalAlpha += seamIntensity * 0.92;
    }

    // 2. 撕开瞬间爆发特效（uBurst: 0 -> 1）
    if (uBurst > 0.001 && uBurst < 0.999) {
      float flashEnv = smoothstep(0.0, 0.08, uBurst) * pow(1.0 - uBurst, 1.35);
      float rayEnv = smoothstep(0.0, 0.11, uBurst) * pow(1.0 - uBurst, 1.05);

      // 2a. 中心高能光团
      float coreFlash = exp(-dist * (4.6 - 1.6 * uBurst)) * flashEnv;
      totalLight += mix(primaryCol, vec3(1.0, 0.98, 0.90), exp(-dist * 9.0)) * coreFlash * 1.65;
      totalAlpha += coreFlash * 0.95;

      // 2b. 旋转放射圣光束（Volumetric God Rays）
      float rays1 = pow(sin(angle * 12.0 + uTime * 1.8 + uBurst * 2.4) * 0.5 + 0.5, 2.5);
      float rays2 = pow(sin(angle * 20.0 - uTime * 1.2 - uBurst * 1.6) * 0.5 + 0.5, 3.2);
      float rayMask = (rays1 * 0.72 + rays2 * 0.58) * exp(-dist * 2.6) * smoothstep(0.01, 0.08, dist);
      totalLight += mix(primaryCol, secondaryCol, rays2) * rayMask * rayEnv * 1.65;
      totalAlpha += rayMask * rayEnv * 0.85;

      // 2c. 双层扩散冲击波光环（Shockwave Halo Rings）
      float ringRadius1 = 0.04 + pow(uBurst, 0.60) * 0.44;
      float ring1 = exp(-pow((dist - ringRadius1) * 28.0, 2.0)) * pow(1.0 - uBurst, 1.0);
      float ringRadius2 = 0.02 + pow(max(0.0, uBurst - 0.05), 0.70) * 0.36;
      float ring2 = exp(-pow((dist - ringRadius2) * 38.0, 2.0)) * pow(1.0 - uBurst, 1.2);
      totalLight += primaryCol * ring1 * 1.25 + secondaryCol * ring2 * 1.05;
      totalAlpha += ring1 * 0.82 + ring2 * 0.68;

      // 2d. 28 颗向四周迸发的星尘火花粒子
      for (int i = 0; i < 28; i++) {
        float fi = float(i);
        float a = hash11(fi * 3.17 + 1.1) * 6.28318;
        float speed = 0.16 + hash11(fi * 5.41 + 2.3) * 0.36;
        float r = 0.02 + pow(uBurst, 0.66) * speed;
        vec2 sparkPos = vec2(cos(a), sin(a)) * r;
        sparkPos.y -= uBurst * uBurst * 0.055;
        float dSpark = length(p - sparkPos);
        float twinkle = 0.55 + 0.45 * sin(uTime * 18.0 + fi * 4.3);
        float spark = smoothstep(0.016, 0.0, dSpark) * twinkle * pow(1.0 - uBurst, 0.9);
        vec3 sCol = mix(primaryCol, secondaryCol, hash11(fi * 7.13));
        totalLight += sCol * spark * 1.5;
        totalAlpha += spark * 0.95;
      }
    }

    float edgeFade = smoothstep(0.5, 0.34, abs(vUv.x - 0.5)) * smoothstep(0.5, 0.34, abs(vUv.y - 0.5));
    float finalAlpha = clamp(totalAlpha * edgeFade, 0.0, 0.95);
    if (finalAlpha < 0.004) discard;

    vec3 outCol = clamp(totalLight / max(totalAlpha, 0.001), 0.0, 1.0);
    gl_FragColor = vec4(outCol, finalAlpha);
  }
`;
