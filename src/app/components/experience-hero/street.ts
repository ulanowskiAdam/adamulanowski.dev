import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  InjectionToken,
  model,
  NgZone,
  OnDestroy,
  signal,
  viewChild,
} from '@angular/core';
import {
  LucideArrowLeft,
  LucideBike,
  LucideCoffee,
  LucideMaximize,
  LucideMinimize,
  LucideMousePointerClick,
  LucideScissors,
} from '@lucide/angular';
import { miniatures, streetOrder } from './miniature-data';
import type { StreetRuntime } from './street.runtime';
import type { StreetView } from './street-camera';

export const STREET_LOADER = new InjectionToken<() => Promise<typeof StreetRuntime>>(
  'Street loader',
  {
    providedIn: 'root',
    factory: () => async () => (await import('./street.runtime')).StreetRuntime,
  },
);

@Component({
  selector: 'app-street',
  imports: [
    LucideArrowLeft,
    LucideBike,
    LucideCoffee,
    LucideMaximize,
    LucideMinimize,
    LucideMousePointerClick,
    LucideScissors,
  ],
  templateUrl: './street.html',
  styleUrl: './street.scss',
  host: {
    '(document:keydown.escape)': 'back()',
    '(document:fullscreenchange)': 'syncFullscreen()',
  },
})
export class Street implements OnDestroy {
  readonly selection = model<StreetView>(null);
  readonly order = streetOrder;
  readonly scenes = miniatures;
  readonly examples = {
    gastronomia: 'Zamówienia online i rezerwacje stolików',
    wizyty: 'Rezerwacje wizyt i przypomnienia SMS',
    fachowcy: 'Wyceny online i sprawdzanie statusu naprawy',
  };
  readonly ready = signal(false);
  readonly failed = signal(false);
  readonly loading = signal(false);
  readonly hover = signal<StreetView>(null);
  readonly canExpand = signal(false);
  readonly fullscreen = signal(false);
  readonly poster = computed(() => {
    const id = this.selection();
    return '/miniatures/street-' + (this.failed() && id ? miniatures[id].file : 'all') + '-v1';
  });
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly load = inject(STREET_LOADER);
  private readonly zone = inject(NgZone);
  private runtime?: StreetRuntime;
  private observer?: IntersectionObserver;
  private destroyed = false;
  private onscreen = true;
  private allowHover = false;

  constructor() {
    afterNextRender(() => {
      this.canExpand.set(!!document.fullscreenEnabled);
      const connection = (
        navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
      ).connection;
      this.allowHover = !connection?.saveData && !connection?.effectiveType?.includes('2g');
      if (typeof IntersectionObserver !== 'undefined') {
        this.observer = new IntersectionObserver(([entry]) => {
          this.onscreen = entry.isIntersecting;
          this.runtime?.visible(this.onscreen);
        });
        this.observer.observe(this.canvas().nativeElement);
      }
    });
  }

  warm(event: PointerEvent) {
    if (this.allowHover && event.pointerType === 'mouse') this.start();
  }

  start() {
    if (this.ready() || this.failed() || this.loading()) return;
    this.loading.set(true);
    this.zone.runOutsideAngular(async () => {
      try {
        const Runtime = await this.load();
        if (this.destroyed || this.failed()) return;
        const runtime = (this.runtime = new Runtime(this.canvas().nativeElement));
        runtime.visible(this.onscreen);
        await runtime.init();
        if (this.destroyed || this.failed()) return;
        this.ready.set(true);
        this.loading.set(false);
        runtime.focus(this.selection());
      } catch {
        if (!this.destroyed) this.unavailable();
      }
    });
  }

  private pick(event: MouseEvent): StreetView {
    const box = this.canvas().nativeElement.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (this.ready()) return this.runtime!.pick(x, y);
    // Hotspots on the fixed 16:10 poster are live before the WebGL chunk arrives.
    if (this.failed() && this.selection()) return this.selection();
    if (y < 0.3 || y > 0.72) return null;
    if (x >= 0.105 && x <= 0.352) return 'wizyty';
    if (x >= 0.368 && x <= 0.64) return 'gastronomia';
    if (x >= 0.655 && x <= 0.92) return 'fachowcy';
    return null;
  }

  point(event: PointerEvent) {
    if (event.pointerType === 'mouse') this.hover.set(this.pick(event));
  }

  visit(event: MouseEvent) {
    const id = this.pick(event);
    if (id) this.select(id);
  }

  select(id: StreetView) {
    this.hover.set(null);
    if (this.selection() === id) return;
    this.selection.set(id);
    if (this.ready()) this.runtime?.focus(id);
    else if (id) this.start();
  }

  back() {
    if (this.selection()) this.select(null);
  }

  async expand() {
    try {
      if (this.fullscreen()) await document.exitFullscreen();
      else await this.host.nativeElement.requestFullscreen();
    } catch {
      this.canExpand.set(false);
    }
  }

  syncFullscreen() {
    this.fullscreen.set(document.fullscreenElement === this.host.nativeElement);
  }

  unavailable() {
    this.failed.set(true);
    this.loading.set(false);
    this.ready.set(false);
    this.runtime?.destroy();
    this.runtime = undefined;
    this.observer?.disconnect();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.observer?.disconnect();
    this.runtime?.destroy();
  }
}
