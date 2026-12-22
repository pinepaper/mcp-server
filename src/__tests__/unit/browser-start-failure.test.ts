/**
 * When the browser cannot start, a tool call did nothing: the reply is an error that says so, never a success
 * carrying code to paste. An agent that reads a success builds every later call on an empty canvas.
 */
import { describe, it, expect } from 'bun:test';
import { executeOrGenerate } from '../../tools/handlers.js';

const deadBrowser = {
  connected: false,
  async connect() { throw new Error('Failed to launch the browser process'); },
} as never;

describe('a browser that does not start', () => {
  it('makes the call an error that names the cause and keeps the code for a person', async () => {
    const r = await executeOrGenerate('app.create("circle", {})', 'Creates a circle', { executionMode: 'puppeteer', executeInBrowser: true, browserController: deadBrowser } as never, 'pinepaper_create_item');
    expect(r.isError).toBe(true);
    const text = (r.content[0] as { text: string }).text;
    expect(text.startsWith('Not run: pinepaper_create_item did nothing')).toBe(true);
    expect(text).toContain('Failed to launch the browser process');
    expect(text).toContain('app.create("circle", {})');
  });

  it('leaves out code too long to paste, and keeps the cause and the fix', async () => {
    const r = await executeOrGenerate(`app.create("circle", {});${' '.repeat(5000)}`, 'Batch', { executionMode: 'puppeteer', executeInBrowser: true, browserController: deadBrowser } as never, 'pinepaper_agent_batch_execute');
    const text = (r.content[0] as { text: string }).text;
    expect(r.isError).toBe(true);
    expect(text).toContain('Failed to launch the browser process');
    expect(text).toContain('PINEPAPER_CHROME_PATH');
    expect(text.length).toBeLessThan(1000);
  });
});
