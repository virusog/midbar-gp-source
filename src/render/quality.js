export const isTouch = () => matchMedia('(pointer:coarse)').matches && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window || /iPhone|iPad|Android/.test(navigator.userAgent));
/** three tiers; auto picks by device, then dynamic resolution keeps the frame rate */
export const TIERS = {
  low: { name: 'Лёгкая', pr: 1.25, shadow: 1024, shR: 38, grass: 1800, rocks: 220, post: false, msaa: true, hi: false, car: [1, 0], tex: 1024, particles: 220, env: 1 },
  mid: { name: 'Средняя', pr: 1.75, shadow: 2048, shR: 48, grass: 8000, rocks: 500, post: false, msaa: true, hi: false, car: [1, 0], tex: 1024, particles: 380, env: 1 },
  high: { name: 'Максимум', pr: 2, shadow: 4096, shR: 72, grass: 24000, rocks: 1300, post: true, msaa: true, hi: true, car: [2, 1], tex: 2048, particles: 800, env: 1 },
};
export const autoTier = () => (isTouch() ? 'mid' : 'high');
/** Soft shadows rest on depth comparison in the texture unit. Some GPUs (the iPhone Simulator among them) accept it without an error and always answer "in shadow": everything turns dark. One pixel tells. */
export function softShadows() {
  const g = document.createElement('canvas').getContext('webgl2'); if (!g) return true;
  try {
    const t = g.createTexture(), D = g.TEXTURE_2D; g.bindTexture(D, t); g.texImage2D(D, 0, g.DEPTH_COMPONENT24, 4, 4, 0, g.DEPTH_COMPONENT, g.UNSIGNED_INT, null); for (const [k, v] of [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_COMPARE_MODE, g.COMPARE_REF_TO_TEXTURE], [g.TEXTURE_COMPARE_FUNC, g.LEQUAL]]) g.texParameteri(D, k, v);
    g.bindFramebuffer(g.FRAMEBUFFER, g.createFramebuffer()); g.framebufferTexture2D(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, D, t, 0); g.drawBuffers([g.NONE]); g.clearDepth(1); g.clear(g.DEPTH_BUFFER_BIT); g.bindFramebuffer(g.FRAMEBUFFER, null);
    const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, 'void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}'], [g.FRAGMENT_SHADER, 'precision highp float;uniform highp sampler2DShadow m;out vec4 c;void main(){c=vec4(texture(m,vec3(.5)));}']]) { const h = g.createShader(k); g.shaderSource(h, '#version 300 es\n' + s); g.compileShader(h); g.attachShader(p, h); }
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return true; g.useProgram(p); g.drawArrays(g.TRIANGLES, 0, 3); const b = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); return g.isContextLost() || b[0] > 127;
  } finally { g.getExtension('WEBGL_lose_context')?.loseContext(); }
}
