import { useEffect, useRef, useState } from "react";
import { Box, Maximize, Minimize, Rotate3D } from "lucide-react";
import {
  ACESFilmicToneMapping,
  OrthographicCamera,
  Vector3,
  WebGLRenderer,
} from "three";
import { gsap } from "gsap";
import { vaultModel } from "./vaultModel";
import type { Mode } from "./TransferFlow";

function mount(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.09;
  const model = vaultModel();
  const { scene, safe, pivot, wheel, flight, dollar, shield, trail } = model;
  const camera = new OrthographicCamera(-4, 4, 3, -3, 0.1, 50);
  camera.position.z = 15;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const view = { yaw: 0.36, pitch: 0.21, dx: 0, dy: 0 };
  const state = { open: 0, spin: -3.5, progress: 0, cover: 0, turn: 0 };
  let mode: Mode = "idle",
    timeline: gsap.core.Timeline | undefined;
  const start = new Vector3();
  function draw() {
    safe.rotation.set(view.pitch + view.dy, view.yaw + view.dx, 0);
    // Pull back while inspecting the open door from the side.
    const offset = Math.min(
      1,
      Math.max(
        0,
        Math.abs(Math.sin((view.yaw - 0.36) / 2)) * 3 +
          Math.abs(view.pitch - 0.21) -
          0.08,
      ),
    );
    camera.zoom = 1 - offset * 0.37;
    camera.updateProjectionMatrix();
    pivot.rotation.y = -1.36 * state.open;
    wheel.rotation.z = state.spin;
    const p = state.progress;
    start
      .set(0.93, 0, 1.38)
      .multiply(safe.scale)
      .applyEuler(safe.rotation)
      .add(safe.position);
    const point = (vec: Vector3, t: number) => {
      vec.set(
        start.x + (2.94 - start.x) * t,
        start.y + (0.36 - start.y) * t + 0.17 * Math.sin(t * Math.PI),
        start.z + (2.2 - start.z) * t,
      );
    };
    point(flight.position, p);
    flight.visible = p > 0.001;
    flight.scale.setScalar(Math.min(1, p * 2.3, Math.max(0, 1 - (p - 1) * 4)));
    flight.rotation.set(-0.12, 0.7 + view.dx, -0.12);
    dollar.rotation.y = state.turn;
    shield.visible = state.cover > 0.001;
    shield.scale.setScalar(state.cover);
    trail.children.forEach((dot, i) => {
      const t = 0.035 + i * 0.047;
      dot.visible = t < p - 0.14 && p < 1.2;
      point(dot.position, t);
    });
    renderer.render(scene, camera);
    Object.assign(canvas.dataset, {
      yaw: safe.rotation.y.toFixed(3),
      door: state.open.toFixed(3),
      flight: p.toFixed(3),
      shield: state.cover.toFixed(3),
    });
  }
  function play(next: Mode, replay = false) {
    mode = next;
    timeline?.kill();
    if (replay && next !== "returned")
      Object.assign(state, {
        open: 0,
        spin: -3.5,
        progress: 0,
        cover: 0,
        turn: 0,
      });
    if (replay && next === "returned")
      Object.assign(state, {
        open: 1,
        spin: 0,
        progress: 1,
        cover: 1,
        turn: 0,
      });
    const stop = mode === "returned",
      send = mode === "protected" || mode === "instant";
    const tl = (timeline = gsap.timeline({
      onUpdate: draw,
      onComplete: () => {
        canvas.dataset.stage = mode;
        draw();
      },
    }));
    canvas.dataset.stage = stop
      ? "returning"
      : state.open < 1
        ? "opening"
        : "moving";
    if (stop) {
      if (state.progress <= 0 || state.progress > 1)
        Object.assign(state, {
          open: 1,
          spin: 0,
          progress: 1,
          cover: 1,
          turn: 0,
        });
      tl.to(state, { cover: 0, duration: 0.21 })
        .to(
          state,
          {
            progress: 0,
            turn: -Math.PI * 2,
            duration: 0.64,
            ease: "power2.inOut",
          },
          0.12,
        )
        .to(state, { open: 0, duration: 0.68, ease: "power3.inOut" }, 0.65)
        .to(state, { spin: -3.5, duration: 0.52, ease: "back.out(1.1)" }, 1.26);
    } else {
      if (state.open < 0.999) {
        tl.to(state, { spin: 0, duration: 0.55, ease: "power2.inOut" }).to(
          state,
          { open: 1, duration: 0.92, ease: "power3.inOut" },
          0.38,
        );
      }
      if (state.progress > 1) Object.assign(state, { progress: 0, cover: 0 });
      if (state.progress > 0)
        tl.to(state, {
          progress: 0,
          cover: 0,
          duration: 0.23,
          ease: "power2.in",
        });
      if (send) {
        tl.fromTo(
          state,
          { turn: -Math.PI * 2 },
          {
            progress: 1,
            turn: 0,
            duration: 0.82,
            ease: "power3.out",
            immediateRender: false,
          },
        );
        if (mode === "protected")
          tl.to(
            state,
            { cover: 1, duration: 0.53, ease: "back.out(1.45)" },
            "-=.36",
          );
        else
          tl.to(
            state,
            { progress: 1.27, duration: 0.45, ease: "power2.in" },
            "+=.18",
          );
      } else tl.set(state, { cover: 0, progress: 0 });
    }
    if (reduced.matches || !tl.duration()) {
      tl.progress(1);
      canvas.dataset.stage = mode;
      draw();
    }
  }
  canvas.addEventListener("webglcontextrestored", draw);
  const observer = new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7, 1500 / w));
    renderer.setSize(w, h, false);
    const width = Math.max(7.75, (6.1 * w) / h);
    camera.left = -width / 2;
    camera.right = width / 2;
    camera.top = (width * h) / w / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    draw();
  });
  observer.observe(canvas);
  function move(values: Partial<typeof view>) {
    gsap.to(view, {
      ...values,
      overwrite: "auto",
      duration: reduced.matches ? 0 : 0.35,
      ease: "power2.out",
      onUpdate: draw,
    });
  }
  const reset = () => move({ yaw: 0.36, pitch: 0.21, dx: 0, dy: 0 });
  let drag:
    | { id: number; x: number; y: number; yaw: number; pitch: number }
    | undefined;
  canvas.onpointerdown = (e) => {
    if (drag || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    gsap.killTweensOf(view);
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      yaw: view.yaw + view.dx,
      pitch: view.pitch + view.dy,
    };
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      if (drag.id !== e.pointerId) return;
      view.yaw = drag.yaw + ((e.clientX - drag.x) * 5) / canvas.clientWidth;
      view.pitch = Math.max(
        -0.85,
        Math.min(
          0.85,
          drag.pitch + ((e.clientY - drag.y) * 3) / canvas.clientHeight,
        ),
      );
      view.dx = view.dy = 0;
      draw();
    } else if (!reduced.matches && e.pointerType === "mouse") {
      move({
        dx: (e.offsetX / canvas.clientWidth - 0.5) * 0.21,
        dy: (e.offsetY / canvas.clientHeight - 0.5) * 0.16,
      });
    }
  };
  canvas.onpointerleave = () => {
    if (!drag) move({ dx: 0, dy: 0 });
  };
  canvas.onlostpointercapture = () => {
    drag = undefined;
  };
  canvas.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4)
      play(mode, true);
    drag = undefined;
  };
  canvas.onkeydown = (e) => {
    if (e.key === "Home") reset();
    else if (e.key === "Enter") play(mode, true);
    else if (e.key === "ArrowLeft" || e.key === "ArrowRight")
      move({ yaw: view.yaw + (e.key === "ArrowLeft" ? -0.35 : 0.35) });
    else return;
    e.preventDefault();
  };
  const settle = () => {
    if (reduced.matches) timeline?.progress(1);
  };
  reduced.addEventListener("change", settle);
  return {
    play,
    reset,
    dispose() {
      canvas.removeEventListener("webglcontextrestored", draw);
      observer.disconnect();
      reduced.removeEventListener("change", settle);
      timeline?.kill();
      gsap.killTweensOf(view);
      model.dispose();
      renderer.dispose();
    },
  };
}
export function Vault({ mode }: { mode: Mode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const controller = useRef<ReturnType<typeof mount> | null>(null);
  const [expanded, expand] = useState(false);
  const [failed, unavailable] = useState(false);
  useEffect(() => {
    try {
      controller.current = mount(canvas.current!);
    } catch (e) {
      console.error(e);
      unavailable(true);
    }
    const exit = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", exit);
    return () => {
      controller.current?.dispose();
      window.removeEventListener("keydown", exit);
    };
  }, []);
  useEffect(() => controller.current?.play(mode), [mode]);
  return (
    <div
      className={"scene" + (expanded ? " expanded" : "")}
      data-testid="flow"
      data-mode={mode}
    >
      {failed ? (
        <div className="fallback">
          <Box size={70} />
          3D preview unavailable · Enable WebGL 2
        </div>
      ) : (
        <>
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label="3D vault. Drag or use left and right arrows to rotate. Enter to replay, Home to reset."
          />
          <div className="controls">
            <span>
              <Rotate3D />
              Drag to rotate
            </span>
            <button
              aria-label="Reset view"
              onPointerUp={(e) => {
                if (e.pointerType === "touch") controller.current?.reset();
              }}
              onClick={() => controller.current?.reset()}
            >
              <Box />
            </button>
            <button
              aria-label={expanded ? "Exit expanded view" : "Expand vault"}
              onClick={() => expand(!expanded)}
            >
              {expanded ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
