import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { Miniature, MINIATURE_LOADER } from './miniature';

const runtime = {
  show: vi.fn(async (_file: string) => true),
  orbit: vi.fn(),
  visible: vi.fn(),
  lighting: vi.fn(),
  destroy: vi.fn(),
};

describe('Miniature', () => {
  function setup(reduced = false) {
    let notify!: (entries: { isIntersecting: boolean }[]) => void;
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: typeof notify) {
          notify = cb;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: MINIATURE_LOADER,
          useValue: async () =>
            class {
              constructor() {
                return runtime;
              }
            },
        },
      ],
    });
    const fixture = TestBed.createComponent(Miniature);
    fixture.componentRef.setInput('industry', 'gastronomia');
    fixture.detectChanges();
    return {
      fixture,
      component: fixture.componentInstance,
      enter: () => {
        notify([{ isIntersecting: true }]);
        fixture.detectChanges();
      },
    };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the poster until interaction and loads only the selected scene', async () => {
    const { fixture, component, enter } = setup();
    expect(fixture.nativeElement.querySelector('img').alt).toContain('Kawiarnia');
    expect(runtime.show).not.toHaveBeenCalled();
    enter();
    expect(runtime.show).not.toHaveBeenCalled();
    component.toggleLight();
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.ready()).toBe(true));
    expect(runtime.show).toHaveBeenCalledExactlyOnceWith('/miniatures/cafe-v1.glb');
    expect(runtime.lighting).toHaveBeenCalledWith(true);
    fixture.destroy();
    expect(runtime.destroy).toHaveBeenCalledTimes(1);
  });

  it('honours the first manual rotation with reduced motion and permits a keyboard reset', async () => {
    const { fixture, component, enter } = setup(true);
    enter();
    expect(runtime.show).not.toHaveBeenCalled();
    component.toggle();
    fixture.detectChanges();
    await vi.waitFor(() => expect(runtime.orbit).toHaveBeenCalledWith(-28));
    component.key(new KeyboardEvent('keydown', { key: 'Home' }));
    expect(component.changed()).toBe(false);
    expect(runtime.orbit).toHaveBeenLastCalledWith(28, 20, false);
  });

  it('ignores a late response from the previous industry', async () => {
    let finish!: (value: boolean) => void;
    runtime.show.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const { fixture, component, enter } = setup();
    enter();
    component.toggle();
    fixture.detectChanges();
    await vi.waitFor(() => expect(runtime.show).toHaveBeenCalledTimes(1));
    fixture.componentRef.setInput('industry', 'wizyty');
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.ready()).toBe(true));
    finish(true);
    await Promise.resolve();
    expect(component.ready()).toBe(true);
    expect(component.item().file).toBe('salon');
  });

  it('keeps a working static gallery when WebGL is unavailable', async () => {
    runtime.show.mockRejectedValueOnce(new Error('WebGL unavailable'));
    const { fixture, component, enter } = setup();
    enter();
    component.toggle();
    fixture.detectChanges();
    await vi.waitFor(() => expect(component.failed()).toBe(true));
    fixture.componentRef.setInput('industry', 'fachowcy');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('img').alt).toContain('Serwis rowerowy');
    expect(fixture.nativeElement.querySelector('button.orbit')).toBeNull();
    expect(runtime.show).toHaveBeenCalledTimes(1);
  });
});
