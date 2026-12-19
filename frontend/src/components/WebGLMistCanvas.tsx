"use client";

import { useEffect, useRef } from "react";

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform vec2 uDrag;
uniform float uHover;
out vec4 outColor;

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec2 toP(vec2 q, float asp) { return (q - 0.5) * vec2(asp, 1.0); }

void pool(
  vec2 p, float asp, float t, vec2 c, vec2 a, vec2 f, float ph, float r, vec3 col, float gain,
  inout vec3 acc, inout float wsum
) {
  vec2 ctr = toP(c + a * vec2(sin(t * f.x + ph), cos(t * f.y + ph * 1.3)), asp);
  vec2 d = p - ctr;
  float w = exp(-dot(d, d) / (r * r)) * gain;
  acc += col * w;
  wsum += w;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / max(1.0, uRes.y);
  vec2 p = toP(uv, asp);
  vec2 m = toP(uMouse, asp);
  float t = uTime * 0.18;

  vec2 warp = vec2(
    noise(p * 0.9 + vec2(t * 0.3, 0.0)),
    noise(p * 0.9 + vec2(4.3, -t * 0.25))
  ) - 0.5;
  vec2 dm = p - m;
  p += warp * 0.45;
  p -= uDrag * vec2(asp, 1.0) * exp(-dot(dm, dm) * 3.0) * 0.55;

  // Obsidian ink ground with drifting electric cobalt, deep cyan, and industrial amber pools
  vec3 acc = vec3(0.018, 0.026, 0.052) * 1.2;
  float wsum = 1.2;
  pool(p, asp, t, vec2(0.24, 0.78), vec2(0.11, 0.07), vec2(0.48, 0.68), 0.0, 0.42, vec3(0.12, 0.36, 0.92), 1.25, acc, wsum);
  pool(p, asp, t, vec2(0.84, 0.76), vec2(0.08, 0.09), vec2(0.55, 0.42), 2.1, 0.32, vec3(0.04, 0.62, 0.74), 0.95, acc, wsum);
  pool(p, asp, t, vec2(0.76, 0.24), vec2(0.09, 0.07), vec2(0.42, 0.62), 4.0, 0.34, vec3(0.88, 0.38, 0.08), 0.85, acc, wsum);
  pool(p, asp, t, vec2(0.12, 0.18), vec2(0.06, 0.06), vec2(0.36, 0.30), 3.3, 0.44, vec3(0.015, 0.02, 0.045), 2.2, acc, wsum);
  pool(p, asp, t, vec2(0.52, 0.52), vec2(0.10, 0.06), vec2(0.50, 0.45), 2.7, 0.36, vec3(0.06, 0.46, 0.44), 0.55, acc, wsum);
  vec3 col = acc / wsum;

  // Interactive pointer light pool
  vec2 dp = p - m;
  col = mix(col, vec3(0.45, 0.75, 1.0), exp(-dot(dp, dp) / 0.045) * uHover * 0.34);

  // Edge vignette into obsidian
  col *= mix(0.55, 1.0, 1.0 - smoothstep(0.32, 1.08, length((uv - vec2(0.5, 0.5)) * vec2(1.0, 1.18))));
  col += (hash(gl_FragCoord.xy + floor(uTime * 24.0) * 7.0) - 0.5) * (3.0 / 255.0);
  outColor = vec4(col, 1.0);
}
`;

export function WebGLMistCanvas({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "aPos");
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    const uRes = gl.getUniformLocation(prog, "uRes");
    const uTime = gl.getUniformLocation(prog, "uTime");
    const uMouse = gl.getUniformLocation(prog, "uMouse");
    const uDrag = gl.getUniformLocation(prog, "uDrag");
    const uHover = gl.getUniformLocation(prog, "uHover");

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    let raf = 0;
    let visible = false;
    let last = 0;
    let time = Math.random() * 40;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, hover: 0, thover: 0, tracking: false };
    const drag = { x: 0, y: 0, tx: 0, ty: 0 };

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.42;
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();

    const draw = () => {
      const now = performance.now();
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      if (!reduced) time += dt;

      const ease = 1 - Math.exp(-dt * 4);
      mouse.x += (mouse.tx - mouse.x) * ease;
      mouse.y += (mouse.ty - mouse.y) * ease;
      mouse.hover += (mouse.thover - mouse.hover) * (1 - Math.exp(-dt * 2.5));

      const follow = 1 - Math.exp(-dt * 6);
      drag.x += (drag.tx - drag.x) * follow;
      drag.y += (drag.ty - drag.y) * follow;
      const decay = Math.exp(-dt * 1.8);
      drag.tx *= decay;
      drag.ty *= decay;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform2f(uDrag, drag.x, drag.y);
      gl.uniform1f(uHover, mouse.hover);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = () => {
      raf = 0;
      if (!visible) return;
      draw();
      if (!reduced || mouse.hover > 0.002) {
        raf = requestAnimationFrame(loop);
      }
    };

    const parent = canvas.parentElement;
    const onPointerMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = r.width ? (e.clientX - r.left) / r.width : 0.5;
      const y = r.height ? 1 - (e.clientY - r.top) / r.height : 0.5;
      if (mouse.tracking) {
        drag.tx = Math.max(-0.25, Math.min(0.25, drag.tx + (x - mouse.tx) * 1.4));
        drag.ty = Math.max(-0.25, Math.min(0.25, drag.ty + (y - mouse.ty) * 1.4));
      }
      mouse.tracking = true;
      mouse.tx = x;
      mouse.ty = y;
      mouse.thover = 1;
      if (visible && !raf) loop();
    };
    const onPointerLeave = () => {
      mouse.tracking = false;
      mouse.thover = 0;
    };
    parent?.addEventListener("pointermove", onPointerMove);
    parent?.addEventListener("pointerleave", onPointerLeave);

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !raf) loop();
    });
    io.observe(canvas);

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      parent?.removeEventListener("pointermove", onPointerMove);
      parent?.removeEventListener("pointerleave", onPointerLeave);
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-12 h-[calc(100%+6rem)] w-[calc(100%+6rem)] blur-[36px] ${className}`}
    />
  );
}
