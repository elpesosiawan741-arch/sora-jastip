import { useLayoutEffect, type RefObject } from 'react';

/** Distance between scenes, in scene units (each scene is drawn on a 1000 × 1000 box). */
const GAP = 1700;
/** Share of each leg spent inside a scene; the rest is travel to the next one. */
const DWELL = 0.62;
/** Scene indexes that need special treatment. */
const QUOTE = 1;
const WAREHOUSE = 2;
const FLIGHT = 3;

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Height of the cord at x: flat inside scenes, a hill between them, high up during the flight. */
function cordY(x: number, count: number): number {
  const u = x / GAP;
  const i = Math.floor(u);
  const hilly = i >= 0 && i < count - 1 && i !== WAREHOUSE && i !== FLIGHT;
  const hill = hilly ? Math.sin(Math.PI * clamp((u - i - 0.16) / 0.68)) ** 2 * 190 : 0;
  const flight = smooth(2.25, 2.85, u) * (1 - smooth(3.2, 3.78, u)) * 250;
  return 868 - hill - flight;
}

/**
 * Drives the landing journey from the scroll position. Works on the DOM directly, because React
 * re-rendering on every scroll frame would be too slow on cheaper phones.
 */
export function useJourney(rootRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const one = <T extends Element = HTMLElement>(q: string) => root.querySelector(q) as unknown as T;
    const track = one('.jr-track');
    const stage = one('.jr-stage');
    const anchor = one('.jr-anchor');
    const canvas = one<HTMLCanvasElement>('.jr-thread');
    const box = one<SVGElement>('.jr-box');
    const plane = one<SVGElement>('.jr-plane');
    const bag = one<SVGElement>('.jr-bag');
    const crate = one<SVGElement>('.jr-crate');
    const kg = one<SVGElement>('.jr-kg');
    const steps = [...root.querySelectorAll<HTMLElement>('.jr-step')];
    const scenes = steps.map((s) => s.querySelector('svg')!);
    const parts = steps.map((s) =>
      [...s.querySelectorAll<SVGElement>('[data-at]')].map((el) => ({ el, at: Number(el.dataset.at), to: Number(el.dataset.to ?? 2) })),
    );
    const colors = steps.map((s) => s.style.getPropertyValue('--c').match(/[\da-f]{2}/gi)!.map((h) => parseInt(h, 16)));
    const dots = [...root.querySelectorAll<HTMLButtonElement>('.jr-rail button')];
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const count = steps.length;
    const legs = count - 1 + DWELL;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let stageHeight = 0;
    let height = 0;
    let scale = 1;
    let focus = 0;
    let top = 64;
    let frame = 0;
    let current = -1;

    const distance = () => track.offsetHeight - stage.clientHeight;
    const pageTop = () => track.getBoundingClientRect().top + window.scrollY - top;

    const draw = () => {
      frame = 0;
      if (!root.classList.contains('jr-live')) return;
      const progress = clamp((top - track.getBoundingClientRect().top) / distance());
      const raw = progress * legs;
      const i = Math.min(count - 1, Math.floor(raw));
      const local = clamp((raw - i) / DWELL);
      const travel = clamp((raw - i - DWELL) / (1 - DWELL));
      const camera = (i + travel * 0.5 + travel * travel * (3 - 2 * travel) * 0.5) * GAP;
      const parcel = travel > 0 ? i * GAP + 150 + travel * (GAP - 300) : i * GAP - 150 + local * 300;
      const toX = (x: number) => focus + (x - camera) * scale;
      const toY = (y: number) => height - (1000 - y) * scale;
      const y = (x: number) => cordY(x, count);

      const from = colors[i]!;
      const to = colors[Math.min(i + 1, count - 1)]!;
      const mix = smooth(0.3, 0.7, travel);
      stage.style.backgroundColor = `rgb(${from.map((v, k) => Math.round(v + (to[k]! - v) * mix)).join(',')})`;

      scenes.forEach((s, k) => {
        const x = toX(k * GAP);
        const visible = Math.abs(x - width / 2) < width / 2 + (k === FLIGHT ? 1250 : 640) * scale;
        s.style.visibility = visible ? 'visible' : 'hidden';
        if (visible) s.style.transform = `translate3d(${x - 500 * scale}px,${height - stageHeight}px,0)`;
      });
      steps.forEach((s, k) => {
        s.classList.toggle('on', (k === i && travel < 0.22) || (k === i + 1 && travel > 0.8));
        const p = k < i ? 1 : k > i ? 0 : local;
        for (const part of parts[k]!) part.el.classList.toggle('in', p >= part.at && p < part.to);
      });

      const weighed = i > WAREHOUSE ? 1 : i < WAREHOUSE ? 0 : smooth(0.5, 0.72, local);
      steps[WAREHOUSE]!.style.setProperty('--k', String(weighed));
      kg.textContent = `${(weighed * 0.4).toFixed(1).replace('.', ',')} kg`;
      steps[count - 1]!.style.setProperty('--k', String(i < count - 1 ? 0 : smooth(0.35, 0.75, local)));

      const active = travel > 0.5 ? Math.min(i + 1, count - 1) : i;
      if (active !== current) {
        current = active;
        dots.forEach((d, k) => {
          d.className = k < active ? 'done' : k === active ? 'now' : '';
          if (k === active) d.setAttribute('aria-current', 'step');
          else d.removeAttribute('aria-current');
        });
      }

      // the cord: solid up to the parcel, dotted ahead of it
      ctx.clearRect(0, 0, width, stageHeight);
      ctx.lineCap = 'round';
      const line = (x0: number, x1: number) => {
        ctx.beginPath();
        for (let x = x0; x < x1; x += 14) ctx.lineTo(toX(x), toY(y(x)));
        ctx.lineTo(toX(x1), toY(y(x1)));
      };
      const left = camera - focus / scale - 20;
      const right = Math.min(camera + (width - focus) / scale + 20, (count - 1) * GAP + 150);
      if (right > parcel) {
        ctx.setLineDash([1, 15 * scale + 5]);
        ctx.lineWidth = 5 * scale + 1;
        ctx.strokeStyle = active === QUOTE || active === WAREHOUSE ? '#ffffffb0' : '#171b2680';
        line(parcel, right);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (parcel > left) {
        line(left, parcel);
        ctx.lineWidth = 15 * scale;
        ctx.strokeStyle = '#fffaf0';
        ctx.stroke();
        ctx.lineWidth = 8 * scale;
        ctx.strokeStyle = '#c8402e';
        ctx.stroke();
      }

      const slope = (Math.atan2(y(parcel + 20) - y(parcel - 20), 40) * 180) / Math.PI;
      const u = parcel / GAP;
      const flying = smooth(2.3, 2.5, u) * (1 - smooth(3.5, 3.7, u));
      const up = toY(y(parcel)) - stageHeight;
      bag.style.display = u > WAREHOUSE ? 'none' : '';
      crate.style.display = u > WAREHOUSE ? '' : 'none';
      box.style.transform = `translate3d(${toX(parcel) - 60}px,${up + 10}px,0) rotate(${slope}deg) scale(${scale * 1.12 * (1 - flying)})`;
      plane.style.visibility = flying > 0.01 ? 'visible' : 'hidden';
      plane.style.transform = `translate3d(${toX(parcel) - 220}px,${up + 110 - 30 * scale}px,0) rotate(${slope * 0.6}deg) scale(${scale * 1.08 * flying})`;
    };

    const measure = () => {
      if (reduced.matches) {
        anchor.style.top = `${steps[QUOTE]!.offsetTop}px`;
        return;
      }
      width = stage.clientWidth;
      stageHeight = stage.clientHeight;
      height = stageHeight - (width <= 700 ? 46 : 20);
      scale = Math.min(height / 1000, width / 560);
      focus = width > 900 ? width * 0.68 : width * 0.5;
      top = parseFloat(getComputedStyle(stage).top) || 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = stageHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      root.style.setProperty('--s', String(scale));
      anchor.style.top = `${(distance() * 1.05) / legs}px`;
      draw();
    };
    const applyMode = () => {
      root.classList.toggle('jr-live', !reduced.matches);
      if (reduced.matches) {
        [...scenes, box, plane].forEach((s) => s.removeAttribute('style'));
        stage.removeAttribute('style');
        [steps[WAREHOUSE]!, steps[count - 1]!].forEach((s) => s.style.removeProperty('--k'));
      }
      measure();
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const onRail = (e: Event) => {
      const i = dots.indexOf((e.target as Element).closest('button') as HTMLButtonElement);
      if (i >= 0) window.scrollTo({ top: pageTop() + (distance() * (i && i + DWELL * 0.8)) / legs, behavior: 'smooth' });
    };

    const rail = one('.jr-rail');
    const resize = new ResizeObserver(measure);
    resize.observe(stage);
    rail.addEventListener('click', onRail);
    window.addEventListener('scroll', onScroll, { passive: true });
    reduced.addEventListener('change', applyMode);
    applyMode();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      rail.removeEventListener('click', onRail);
      window.removeEventListener('scroll', onScroll);
      reduced.removeEventListener('change', applyMode);
    };
  }, [rootRef]);
}
