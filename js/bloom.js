import * as THREE from "three";

/* ==================================================================
 *  轻量 Bloom 后期：亮部提取 → 高斯模糊 → 叠加
 *  不依赖 EffectComposer，纯 three 核心实现，便于单文件打包
 * ================================================================== */

const BRIGHT_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uThreshold;
  uniform float uSoft;
  varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tDiffuse, vUv).rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float w = smoothstep(uThreshold, uThreshold + uSoft, lum);
    gl_FragColor = vec4(c * w, 1.0);
  }
`;

const BLUR_FRAG = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform vec2 uDir;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    sum += texture2D(tDiffuse, vUv - uDir * 4.0).rgb * 0.051;
    sum += texture2D(tDiffuse, vUv - uDir * 3.0).rgb * 0.0918;
    sum += texture2D(tDiffuse, vUv - uDir * 2.0).rgb * 0.12245;
    sum += texture2D(tDiffuse, vUv - uDir * 1.0).rgb * 0.1531;
    sum += texture2D(tDiffuse, vUv).rgb                * 0.1633;
    sum += texture2D(tDiffuse, vUv + uDir * 1.0).rgb * 0.1531;
    sum += texture2D(tDiffuse, vUv + uDir * 2.0).rgb * 0.12245;
    sum += texture2D(tDiffuse, vUv + uDir * 3.0).rgb * 0.0918;
    sum += texture2D(tDiffuse, vUv + uDir * 4.0).rgb * 0.051;
    gl_FragColor = vec4(sum, 1.0);
  }
`;

const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tScene;
  uniform sampler2D tBloom;
  uniform float uStrength;
  varying vec2 vUv;
  void main() {
    vec3 base = texture2D(tScene, vUv).rgb;
    vec3 glow = texture2D(tBloom, vUv).rgb;
    vec3 c = base + glow * uStrength;
    // 轻微软压缩，避免高光溢出成纯白
    c = c / (1.0 + max(c - 0.8, 0.0) * 0.35);
    gl_FragColor = vec4(c, 1.0);
  }
`;

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export function createBloom(renderer) {
  const size = new THREE.Vector2();
  renderer.getSize(size);

  const opts = { type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false };
  // 延迟分配：关闭 Bloom 时不占显存（低画质/软件渲染机器可以省下几十 MB）
  let rtScene = null;
  let rtHalf = null;
  let rtBlur = null;
  let rtQuarter = null;
  let rtQuarterBlur = null;
  let curW = 0, curH = 0;

  function allocate(w, h) {
    if (rtScene && curW === w && curH === h) return;
    disposeTargets();
    curW = w; curH = h;
    const halfW = Math.max(2, Math.floor(w / 2));
    const halfH = Math.max(2, Math.floor(h / 2));
    const quarterW = Math.max(2, Math.floor(w / 4));
    const quarterH = Math.max(2, Math.floor(h / 4));
    rtScene = new THREE.WebGLRenderTarget(w, h, opts);
    rtHalf = new THREE.WebGLRenderTarget(halfW, halfH, { ...opts, depthBuffer: false });
    rtBlur = new THREE.WebGLRenderTarget(halfW, halfH, { ...opts, depthBuffer: false });
    rtQuarter = new THREE.WebGLRenderTarget(quarterW, quarterH, { ...opts, depthBuffer: false });
    rtQuarterBlur = new THREE.WebGLRenderTarget(quarterW, quarterH, { ...opts, depthBuffer: false });
    curHalfW = halfW; curHalfH = halfH; curQuarterW = quarterW; curQuarterH = quarterH;
  }
  let curHalfW = 2, curHalfH = 2, curQuarterW = 2, curQuarterH = 2;

  function disposeTargets() {
    for (const rt of [rtScene, rtHalf, rtBlur, rtQuarter, rtQuarterBlur]) {
      if (rt) rt.dispose();
    }
    rtScene = rtHalf = rtBlur = rtQuarter = rtQuarterBlur = null;
    curW = curH = 0;
  }

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  quadScene.add(quad);

  const brightMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uThreshold: { value: 0.8 },
      uSoft: { value: 0.22 },
    },
    vertexShader: VERT,
    fragmentShader: BRIGHT_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const blurMat = new THREE.ShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      uDir: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: VERT,
    fragmentShader: BLUR_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const compositeMat = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: null },
      tBloom: { value: null },
      uStrength: { value: 0.5 },
    },
    vertexShader: VERT,
    fragmentShader: COMPOSITE_FRAG,
    depthTest: false,
    depthWrite: false,
  });

  const state = { enabled: false, strength: 0.5, threshold: 0.8 };

  function passQuad(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(quadScene, quadCam);
  }

  function render(scene, camera) {
    if (!state.enabled) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }

    // 启用时才分配渲染目标，并按当前画布尺寸重建
    const w = renderer.domElement.width || 1;
    const h = renderer.domElement.height || 1;
    allocate(w, h);

    const prevClear = renderer.autoClear;
    renderer.autoClear = false;

    // 1. 场景 → rtScene
    renderer.setRenderTarget(rtScene);
    renderer.clear();
    renderer.render(scene, camera);

    // 2. 亮部提取：rtScene → rtHalf
    brightMat.uniforms.tDiffuse.value = rtScene.texture;
    brightMat.uniforms.uThreshold.value = state.threshold;
    passQuad(brightMat, rtHalf);

    // 3. 横向模糊：rtHalf → rtBlur
    blurMat.uniforms.tDiffuse.value = rtHalf.texture;
    blurMat.uniforms.uDir.value.set(1 / curHalfW, 0);
    passQuad(blurMat, rtBlur);

    // 4. 纵向模糊并降采样：rtBlur → rtQuarter
    blurMat.uniforms.tDiffuse.value = rtBlur.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / curHalfH);
    passQuad(blurMat, rtQuarter);

    // 5. 1/4 分辨率再模糊一轮：rtQuarter → rtQuarterBlur
    blurMat.uniforms.tDiffuse.value = rtQuarter.texture;
    blurMat.uniforms.uDir.value.set(1 / curQuarterW, 0);
    passQuad(blurMat, rtQuarterBlur);

    // 6. 回到 1/2 分辨率并做纵向模糊：rtQuarterBlur → rtHalf
    blurMat.uniforms.tDiffuse.value = rtQuarterBlur.texture;
    blurMat.uniforms.uDir.value.set(0, 1 / curQuarterH);
    passQuad(blurMat, rtHalf);

    // 7. 合成到屏幕
    compositeMat.uniforms.tScene.value = rtScene.texture;
    compositeMat.uniforms.tBloom.value = rtHalf.texture;
    compositeMat.uniforms.uStrength.value = state.strength;
    passQuad(compositeMat, null);

    renderer.autoClear = prevClear;
  }

  function setSize() {
    // 尺寸变化时下次渲染自动重建目标
    disposeTargets();
  }

  return {
    render,
    setSize,
    setEnabled(on) {
      const next = !!on;
      if (!next) disposeTargets();
      state.enabled = next;
    },
    get enabled() { return state.enabled; },
    setStrength(v) { state.strength = v; },
    dispose() {
      disposeTargets();
      brightMat.dispose(); blurMat.dispose(); compositeMat.dispose();
      quad.geometry.dispose();
    },
  };
}
