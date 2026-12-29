import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  NgZone,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import { LucideRotate3d, LucideRotateCcw, LucideMoon, LucideSun } from '@lucide/angular';
import { miniatures } from './miniature-data';
import type { IndustryId } from './configurator.store';
import type { MiniatureRuntime } from './miniature.runtime';

export const MINIATURE_LOADER = new InjectionToken<() => Promise<typeof MiniatureRuntime>>(
  'Miniature loader',
  {
    providedIn: 'root',
    factory: () => async () => (await import('./miniature.runtime')).MiniatureRuntime,
  },
);

@Component({
  selector: 'app-miniature',
  imports: [LucideRotate3d, LucideRotateCcw, LucideMoon, LucideSun],
  template: `
    <div
      #stage
      class="model"
      [class.live]="ready()"
      [class.static]="failed()"
      [class.evening]="night() && !failed()"
      [class.dragging]="dragging()"
      (pointerdown)="down($event)"
      (pointermove)="move($event)"
      (pointerleave)="leave()"
      (pointerup)="release($event)"
      (pointercancel)="release($event)"
      (lostpointercapture)="release($event)"
    >
      <img
        [src]="base() + '-560.webp'"
        [attr.srcset]="base() + '-560.webp 560w, ' + base() + '-1120.webp 1120w'"
        [attr.sizes]="
          compact() ? '320px' : '(max-width: 600px) 92vw, (max-width: 899px) 460px, 600px'
        "
        width="1120"
        height="952"
        [alt]="item().alt"
        decoding="async"
        fetchpriority="high"
      />
      <canvas #canvas aria-hidden="true" (webglcontextlost)="unavailable()"></canvas>
    </div>
    @if (!failed()) {
      <button
        type="button"
        class="light"
        (click)="toggleLight()"
        [attr.aria-label]="night() ? 'Włącz widok dzienny' : 'Włącz widok nocny'"
      >
        @if (night()) {
          <svg lucideSun [size]="18" />
        } @else {
          <svg lucideMoon [size]="17" />
        }
        <span>{{ night() ? 'Dzień' : 'Noc' }}</span>
      </button>
      <button
        type="button"
        class="orbit"
        [class.reset]="changed()"
        [attr.aria-busy]="pending()"
        [attr.aria-label]="
          changed()
            ? 'Przywróć widok makiety'
            : 'Obróć makietę. Użyj też strzałek w lewo i w prawo.'
        "
        (click)="toggle()"
        (keydown)="key($event)"
      >
        @if (changed()) {
          <svg lucideRotateCcw [size]="17" />
        } @else {
          <svg lucideRotate3d [size]="19" />
        }
        <span>{{ pending() ? 'Wczytuję 3D' : changed() ? 'Przywróć widok' : 'Obróć 3D' }}</span>
      </button>
    } @else {
      <span class="static-label" role="status">Widok statyczny</span>
    }
  `,
  styleUrl: './miniature.scss',
  host: { '[class.compact]': 'compact()' },
})
export class Miniature implements OnDestroy {
  readonly industry = input.required<IndustryId | null>();
  readonly compact = input(false);
  readonly item = computed(() => miniatures[this.industry() ?? 'gastronomia']);
  readonly base = computed(() => '/miniatures/' + this.item().file + '-v1');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private readonly zone = inject(NgZone);
  private readonly load = inject(MINIATURE_LOADER);
  private readonly loaded = signal('');
  readonly ready = computed(() => this.loaded() === this.base());
  readonly changed = signal(false);
  readonly night = signal(false);
  readonly failed = signal(false);
  readonly pending = signal(false);
  readonly dragging = signal(false);
  private readonly enabled = signal(false);
  private observer?: IntersectionObserver;
  private runtime?: MiniatureRuntime;
  private intersecting = false;
  private allowHover = false;
  private destroyed = false;
  private motion?: MediaQueryList;
  private desired?: number;
  private drag?: { pointer: number; x: number; angle: number; width: number };

  constructor() {
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined' || typeof window.matchMedia !== 'function') {
        this.unavailable();
        return;
      }
      this.motion = matchMedia('(prefers-reduced-motion: reduce)');
      const connection = (
        navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
      ).connection;
      // Keep the Cycles render on first paint. Start WebGL on a mouse move,
      // an intentional horizontal drag, a light switch or a keyboard rotation.
      this.allowHover = !connection?.saveData && !connection?.effectiveType?.includes('2g');
      this.observer = new IntersectionObserver(([entry]) => {
        this.intersecting = entry.isIntersecting;
        this.runtime?.visible(this.intersecting);
      });
      this.observer.observe(this.stage().nativeElement);
    });

    effect(() => {
      this.base();
      this.drag = undefined;
      this.dragging.set(false);
      this.changed.set(false);
      this.desired = undefined;
      this.pending.set(false);
      this.loaded.set('');
    });

    effect((onCleanup) => {
      const file = this.base();
      if (!this.enabled() || this.failed()) return;
      let stale = false;
      onCleanup(() => {
        stale = true;
      });
      this.zone.runOutsideAngular(async () => {
        try {
          if (!this.runtime) {
            const Runtime = await this.load();
            if (stale || this.destroyed) return;
            this.runtime = new Runtime(this.canvas().nativeElement);
            this.runtime.visible(this.intersecting);
          }
          if ((await this.runtime.show(file + '.glb')) && !stale && !this.destroyed) {
            this.runtime.lighting(this.night());
            this.loaded.set(file);
            this.pending.set(false);
            if (this.desired !== undefined) this.runtime?.orbit(this.desired);
          }
        } catch {
          if (!stale && !this.destroyed) this.unavailable();
        }
      });
    });
  }

  private rotate(angle: number, direct = false) {
    this.enabled.set(true);
    this.desired = Math.min(60, Math.max(-60, angle));
    this.changed.set(this.desired !== 28);
    this.pending.set(!this.ready());
    this.runtime?.orbit(this.desired, 20, direct);
  }

  toggleLight() {
    this.enabled.set(true);
    this.pending.set(!this.ready());
    this.night.update((value) => !value);
    this.runtime?.lighting(this.night());
  }

  toggle() {
    this.rotate(this.changed() ? 28 : -28);
  }

  key(event: KeyboardEvent) {
    const current = this.desired ?? this.runtime?.angle ?? 28;
    if (event.key === 'ArrowLeft') this.rotate(current - 12);
    else if (event.key === 'ArrowRight') this.rotate(current + 12);
    else if (event.key === 'Home') this.rotate(28);
    else return;
    event.preventDefault();
  }

  down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || this.failed()) return;
    const host = this.stage().nativeElement;
    this.drag = {
      pointer: event.pointerId,
      x: event.clientX,
      angle: this.runtime?.angle ?? 28,
      width: host.clientWidth,
    };
    host.setPointerCapture(event.pointerId);
  }

  move(event: PointerEvent) {
    if (this.failed() || !event.isPrimary) return;
    if (this.drag?.pointer === event.pointerId) {
      const dx = event.clientX - this.drag.x;
      if (Math.abs(dx) < 3 && !this.dragging()) return;
      this.dragging.set(true);
      this.rotate(this.drag.angle - (dx * 155) / this.drag.width, true);
    } else if (
      this.allowHover &&
      !this.changed() &&
      !this.motion?.matches &&
      event.pointerType === 'mouse'
    ) {
      this.enabled.set(true);
      if (!this.ready()) return;
      const r = this.stage().nativeElement.getBoundingClientRect();
      this.runtime?.orbit(
        28 - 27 * ((event.clientX - r.left) / r.width - 0.5),
        25 - (10 * (event.clientY - r.top)) / r.height,
      );
    }
  }

  release(event: PointerEvent) {
    if (this.drag?.pointer !== event.pointerId) return;
    this.drag = undefined;
    this.dragging.set(false);
  }

  leave() {
    if (!this.changed() && !this.drag) this.runtime?.orbit(28);
  }

  unavailable() {
    this.failed.set(true);
    this.pending.set(false);
    this.loaded.set('');
    this.observer?.disconnect();
    this.runtime?.destroy();
    this.runtime = undefined;
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.observer?.disconnect();
    this.runtime?.destroy();
  }
}
