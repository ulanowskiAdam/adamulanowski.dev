import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Street, STREET_LOADER } from './street';
import { destination, overview, travel, type Storefronts } from './street-camera';
import { streetOrder } from './miniature-data';

const shops: Storefronts = {
  wizyty: [-6.87, -0.57, 0.122],
  gastronomia: [0, 0, 0],
  fachowcy: [6.87, -0.57, -0.122],
};

describe('Street camera', () => {
  for (const id of streetOrder) {
    it('dollies towards ' + id + ' and returns to the same wide shot', () => {
      const close = destination(id, shops);
      const poses = Array.from({ length: 61 }, (_, i) => travel(overview, close, i / 60));
      expect(poses[0]).toEqual(overview);
      expect(poses.at(-1)).toEqual(close);
      expect(Math.abs(close.x - shops[id][0])).toBeLessThan(0.2);
      expect(poses.slice(1).every((p, i) => p.distance < poses[i].distance)).toBe(true);
      expect(poses[1].distance).toBeCloseTo(overview.distance, 1);
      expect(travel(close, overview, 1)).toBe(overview);
    });
  }

  it('backs out to cross the street and retargets from the current frame', () => {
    const a = destination('wizyty', shops),
      b = destination('fachowcy', shops);
    const mid = travel(a, b, 0.5);
    expect(mid.distance).toBeGreaterThan(a.distance);
    expect(Math.abs(mid.x)).toBeLessThan(0.2);
    expect(travel(mid, overview, 0)).toEqual(mid);
    expect(travel(mid, overview, 1.4)).toEqual(overview);
  });
});

describe('Interactive street', () => {
  function setup() {
    const runtime = {
      init: vi.fn(async () => {}),
      focus: vi.fn(),
      pick: vi.fn(),
      visible: vi.fn(),
      destroy: vi.fn(),
    };
    const load = vi.fn(
      async () =>
        class {
          constructor() {
            return runtime;
          }
        },
    );
    TestBed.configureTestingModule({ providers: [{ provide: STREET_LOADER, useValue: load }] });
    const fixture = TestBed.createComponent(Street);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    const canvas = fixture.nativeElement.querySelector('canvas') as HTMLCanvasElement;
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 100, 800, 500));
    const click = (x: number, y = 350) =>
      canvas.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y }));
    return { component, fixture, load, runtime, canvas, click };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('keeps the first render light and accepts a direct tap before Three.js is loaded', async () => {
    const { load, click, runtime, component } = setup();
    click(430, 125);
    expect(load).not.toHaveBeenCalled();
    click(220);
    expect(component.selection()).toBe('wizyty');
    await vi.waitFor(() => expect(runtime.focus).toHaveBeenLastCalledWith('wizyty'));
    runtime.pick.mockReturnValue('fachowcy');
    click(644);
    expect(runtime.focus).toHaveBeenLastCalledWith('fachowcy');
    expect(load).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(runtime.focus).toHaveBeenLastCalledWith(null);
  });

  it('respects the last choice while assets are arriving', async () => {
    const { click, runtime, component } = setup();
    let done!: () => void;
    runtime.init.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
    );
    click(210);
    await vi.waitFor(() => expect(runtime.init).toHaveBeenCalled());
    click(430);
    click(650);
    done();
    await vi.waitFor(() => expect(component.ready()).toBe(true));
    expect(runtime.focus).toHaveBeenCalledExactlyOnceWith('fachowcy');
  });

  it('continues via posters after losing the WebGL context', async () => {
    const { click, runtime, component, canvas } = setup();
    click(430);
    await vi.waitFor(() => expect(component.ready()).toBe(true));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(runtime.destroy).toHaveBeenCalledTimes(1);
    expect(component.poster()).toContain('street-cafe');
    component.back();
    expect(component.poster()).toContain('street-all');
    click(665);
    expect(component.poster()).toContain('street-workshop');
  });

  it('does not move the camera after leaving the page', async () => {
    const { fixture, click, runtime } = setup();
    let done!: () => void;
    runtime.init.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          done = resolve;
        }),
    );
    click(420);
    await vi.waitFor(() => expect(runtime.init).toHaveBeenCalled());
    fixture.destroy();
    done();
    await Promise.resolve();
    expect(runtime.destroy).toHaveBeenCalledTimes(1);
    expect(runtime.focus).not.toHaveBeenCalled();
  });
});
