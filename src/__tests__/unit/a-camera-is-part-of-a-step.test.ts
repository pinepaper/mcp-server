/**
 * One undo takes a camera away and one redo brings it back, as it was made. A studio's step holds the relations of the items, and the
 * camera is on none; a newer studio writes it into the same list.
 */
import { describe, expect, it } from 'bun:test';
import { EFFECT_BEFORE_JS, effectAfterJs } from '../../tools/effect-check.js';
import { KEPT_CAPTURE_JS } from '../../tools/kept.js';
import { handleToolCall } from '../../tools/handlers.js';

type Any = Record<string, any>;
const run = (code: string, app: Any, win: Any): Any => new Function('app', 'window', 'paper', `return ${code.trim().replace(/;$/, '')}`)(app, win, undefined);

/** The history of a studio and its camera. The studio adds a length of 2 s to a camera that states none, and notes that nobody stated it. */
function studio(newer: boolean): Any {
  const reg: Any = {
    _cameraAnimation: null,
    make(p: Any) { reg._cameraAnimation = { params: { duration: 2, loop: false, ...p, _durationAuto: p.duration === undefined, _initialized: true, _startTime: 7 } }; },
    hasCameraAnimation: () => !!reg._cameraAnimation, getCameraAnimationParams: () => (reg._cameraAnimation ? reg._cameraAnimation.params : null),
    removeCameraAnimation() { reg._cameraAnimation = null; },
  };
  const app: Any = { items: 0, zoom: 1, relationRegistry: reg, getItemById: () => null, fitView() { reg.removeCameraAnimation(); app.zoom = 1; }, _initialized: new Set() };
  const h: Any = app.historyManager = {
    history: [] as string[], currentIndex: -1, batchMode: false, _saveDebounceTimer: null,
    captureSnapshot: () => ({ paper: app.items, relationData: newer && reg._cameraAnimation ? [{ fromId: 'camera', toId: null, relation: 'camera_animates', params: { keyframes: reg._cameraAnimation.params.keyframes } }] : app.items ? [{ fromId: 'moon', toId: 'earth', relation: 'orbits', params: {} }] : null }),
    applySnapshot(s: Any) { app.items = s.paper; if (newer) reg.removeCameraAnimation(); (s.relationData || []).forEach((r: Any) => { if (r.relation === 'camera_animates') reg.make(r.params); }); return 'put'; },
    saveState() { h.history = [...h.history.slice(0, h.currentIndex + 1), JSON.stringify(h.captureSnapshot())]; h.currentIndex = h.history.length - 1; },
    saveStateDebounced() { h.saveState(); },
    go(by: number) { h.currentIndex += by; h.applySnapshot(JSON.parse(h.history[h.currentIndex])); },
  };
  h.saveState();
  return app;
}
const call = (app: Any, win: Any, does: () => void): Any => { run(EFFECT_BEFORE_JS, app, win); does(); return run(effectAfterJs([]), app, win); };
const keys = (app: Any): number[] | null => app.relationRegistry._cameraAnimation?.params.keyframes.map((k: Any) => k.time) ?? null;

for (const newer of [false, true]) {
  describe(`a step of ${newer ? 'a studio that writes the camera itself' : 'a studio that leaves the camera out'}`, () => {
    it('takes the camera away and brings it back, and the item made before it stays', () => {
      const app = studio(newer), win: Any = {}, h = app.historyManager;
      call(app, win, () => { app.items = 1; h.saveState(); });
      call(app, win, () => { app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 4 }] }); app.zoom = 3; });
      h.go(-1);
      expect([app.items, keys(app), app.zoom]).toEqual([1, null, 1]);
      h.go(1);
      expect([app.items, keys(app)]).toEqual([1, [0, 4]]);
      // Nobody stated its length, so it still runs to its last key.
      expect(app.relationRegistry._cameraAnimation.params._durationAuto).toBe(true);
      expect(JSON.parse(h.history[h.currentIndex]).relationData.filter((r: Any) => r.relation === 'camera_animates')).toHaveLength(1);
    });

    it('goes back to the camera before, and leaves a page without one alone', () => {
      const app = studio(newer), win: Any = {}, h = app.historyManager;
      call(app, win, () => { app.items = 1; h.saveState(); }); app.zoom = 5;
      h.go(-1); h.go(1);
      expect([keys(app), app.zoom]).toEqual([null, 5]);
      call(app, win, () => { app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 1 }] }); });
      call(app, win, () => { app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 6 }], duration: 3 }); app.zoom = 3; });
      h.go(-1);
      expect([keys(app), app.zoom]).toEqual([[0, 1], 3]);
      h.go(1);
      expect(keys(app)).toEqual([0, 6]);
    });
  });
}

describe('a call that is taken back when it fails', () => {
  it('has the camera in its step too, though it is the first of all and not looked at before and after', async () => {
    const app = studio(false), win: Any = {}, h = app.historyManager;
    const controller = {
      connected: true, connect: async () => undefined, takeScreenshot: async () => undefined,
      executeCode: async (code: string) => {
        if (code.includes('__ppPreRunIds')) { new Function('app', 'window', 'paper', code)(app, win, undefined); return { success: true, result: { ok: true } }; }
        if (code.includes('camera_animates')) { app.items = 1; app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 3 }] }); h.saveState(); }
        return { success: true, result: { success: true, itemIds: ['item_1'], results: [] } };
      },
    };
    await handleToolCall('pinepaper_agent_batch_execute', { operations: [{ type: 'relation', sourceId: 'item_1', relationType: 'camera_animates', relationOptions: { keyframes: [{ time: 0, zoom: 1 }, { time: 3, zoom: 2 }] } }] }, { browserController: controller as never, executeInBrowser: true, staleBuildChecked: true } as never);
    expect(keys(app)).toEqual([0, 3]);
    h.go(-1);
    expect([app.items, keys(app)]).toEqual([0, null]);
    h.go(1);
    expect([app.items, keys(app)]).toEqual([1, [0, 3]]);
  });
});

describe('a call that comes at once after another', () => {
  // The studio puts what follows at once into one step, and takes it a moment later: in the middle of the next call.
  const waiting = (cost: number): Any => {
    const app = studio(false), h = app.historyManager;
    Object.assign(h, { _lastSnapshotCostMs: cost, saveStateDebounced() { h._saveDebounceTimer = 1; }, _flushPendingSave() { if (h._saveDebounceTimer) { h._saveDebounceTimer = null; h.saveState(); } } });
    return app;
  };
  it('has a step of its own, with the item before it in the step before', () => {
    const app = waiting(4), win: Any = {}, h = app.historyManager;
    call(app, win, () => { app.items = 1; h.saveStateDebounced(); });
    call(app, win, () => { app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 1 }] }); });
    // An export may come next, and a studio records nothing while it runs.
    expect([h._saveDebounceTimer, h.history.length]).toEqual([null, 3]);
    h.go(-1);
    expect([app.items, keys(app)]).toEqual([1, null]);
    h.go(1);
    expect([app.items, keys(app)]).toEqual([1, [0, 1]]);
  });
  it('shares one where each step takes long', () => {
    const app = waiting(400), win: Any = {}, h = app.historyManager;
    call(app, win, () => { app.items = 1; h.saveStateDebounced(); });
    call(app, win, () => { app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 1 }] }); });
    h._flushPendingSave();
    expect(h.history).toHaveLength(2);
  });
});

describe('a camera in a saved file', () => {
  it('keeps a length that was stated, and none that the studio added', () => {
    const app = studio(false), saved = (): Any => new Function('app', 'window', `${KEPT_CAPTURE_JS}\nreturn __ppKeep({}).kept.camera;`)(app, {});
    app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 4 }], _director: { shots: 2 } });
    expect(saved()).toEqual({ keyframes: [{ time: 0 }, { time: 4 }], loop: false, _director: { shots: 2 } });
    app.relationRegistry.make({ keyframes: [{ time: 0 }, { time: 4 }], duration: 3 });
    expect(saved()).toEqual({ keyframes: [{ time: 0 }, { time: 4 }], loop: false, duration: 3 });
  });
});
