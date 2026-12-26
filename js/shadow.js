// Sun shadows with a memory. Houses, trees and fences are drawn into a depth map only when the rider has moved on a few metres;
// each frame copies that map and adds only what moves. Plain 16-bit depth with the chip's own comparison filter: a quarter of the memory, a third of the reads.
import * as T from 'three';

const SUN = new T.Vector3(Math.cos(.868) * Math.cos(.227), Math.sin(.227), Math.sin(.868) * Math.cos(.227));   // same as in core.js
export const SH = { uSN: { value: null }, uSF: { value: null } };
export const MOVES = 1, STILL = 2;                       // layers
export class SunShadow {
  constructor(r, light, size, ext, far = null) {
    SunShadow.hook(r); this.r = r; this.light = light; this.n = size; this.ext = ext; const gl = this.gl = r.getContext(), S = light.shadow; S.mapSize.set(size, size); Object.assign(S.camera, { left: -ext, right: ext, top: ext, bottom: -ext }); S.camera.updateProjectionMatrix(); S.autoUpdate = S.needsUpdate = false;
    this.out = this.make(); this.still = far ? this.out : this.make(); S.map = this.out.rt; this.eye = new T.PerspectiveCamera(); this.c = new T.Vector3(1e9, 0, 0); this.p = new T.Vector3(); this.u = new T.Vector3(0, 1, 0).cross(SUN).normalize(); this.v = SUN.clone().cross(this.u); this.redraws = 0;
  }
  make() {                                               // a framebuffer holding nothing but depth, handed to three.js ready-made
    const gl = this.gl, r = this.r, t = gl.createTexture(), f = gl.createFramebuffer(), n = this.n; r.state.activeTexture(gl.TEXTURE0); r.state.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, n, n);
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
    r.state.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) console.error('shadow map not complete'); r.state.bindFramebuffer(gl.FRAMEBUFFER, null);
    const tex = new T.Texture(), p = r.properties.get(tex); p.__webglTexture = t; p.__webglInit = true; p.__version = 0; tex.version = 0; const rt = new T.WebGLRenderTarget(n, n, { depthBuffer: false }); r.setRenderTargetFramebuffer(rt, f); return { t, f, tex, rt };
  }
  // three.js can only draw depth from inside a render call, so jobs wait for the next one
  static hook(r) { if (r.shadowMap.jobs) return; const sm = r.shadowMap, own = sm.render.bind(sm); sm.jobs = []; sm.own = own; sm.render = () => { const J = sm.jobs; if (!J.length) return; sm.jobs = []; for (const j of J) j(); }; }
  draw(scene, target, mask, keep) {
    const r = this.r, sm = r.shadowMap, S = this.light.shadow, clear = r.clear; S.map = target.rt; this.eye.layers.mask = mask; S.needsUpdate = sm.needsUpdate = true; if (keep) r.clear = () => { }; sm.own([this.light], scene, this.eye); r.clear = clear; S.map = this.out.rt; S.needsUpdate = sm.needsUpdate = false;
  }
  place(c) { const l = this.light, tx = 2 * this.ext / this.n, a = Math.round(c.dot(this.u) / tx) * tx, b = Math.round(c.dot(this.v) / tx) * tx; l.target.position.copy(this.u).multiplyScalar(a).addScaledVector(this.v, b).addScaledVector(SUN, c.dot(SUN)); l.position.copy(l.target.position).addScaledVector(SUN, 230); l.updateMatrixWorld(true); l.target.updateMatrixWorld(true); }
  update(scene, c, slack) {
    const move = this.stale || this.c.distanceTo(c) > slack; if (move) { this.stale = false; this.c.copy(c); this.place(c); this.redraws++; }
    this.r.shadowMap.jobs.push(() => {
      if (move) this.draw(scene, this.still, 1 << STILL); const gl = this.gl, st = this.r.state, n = this.n;
      st.setScissorTest(false); st.bindFramebuffer(gl.READ_FRAMEBUFFER, this.still.f); st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.out.f); gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.DEPTH_BUFFER_BIT, gl.NEAREST); st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      this.draw(scene, this.out, 1 << MOVES, true);
    });
  }
}
