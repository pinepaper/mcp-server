/**
 * A generator this server lists and the running studio does not have. The server's list is built from the engine's
 * source and can be ahead of the build a studio serves (1.7.1 listed nine generators before production had them).
 * Measured on production 2026-11-29: execute_generator drawQuizCard answered success: true and drew nothing. It is
 * now refused by name, in execute_generator and in the batch op, on a studio that can list what it has.
 */
import { describe, it, expect } from 'bun:test';
import { codeGenerator } from '../../types/code-generator.js';

async function run(name: string, listed: unknown, custom?: () => void) {
  let ran = 0;
  const app: Record<string, unknown> = {
    generatorRegistry: { get: () => undefined },
    executeGenerator: async () => { ran++; },
  };
  if (listed !== undefined) app.listGenerators = async () => listed;
  if (custom) app[name] = custom;
  const code = codeGenerator.generateExecuteGenerator({ generatorName: name, params: {} } as never);
  const body = code.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  const r = await new Function('app', `return ${body.trim().replace(/;\s*$/, '')}`)(app);
  return { r, ran };
}

describe('execute_generator on a studio that lacks the generator', () => {
  it('is refused by name, and nothing runs', async () => {
    const { r, ran } = await run('drawQuizCard', [{ name: 'drawSunburst' }, { name: 'drawBokeh' }]);
    expect(ran).toBe(0);
    expect(r.success).toBe(false);
    expect(r.error).toContain('drawQuizCard');
    expect(r.error).toContain('pinepaper_list_generators');
  });

  it('runs when the studio lists it, as names or as objects', async () => {
    expect((await run('drawSunburst', [{ name: 'drawSunburst' }])).ran).toBe(1);
    expect((await run('drawSunburst', ['drawSunburst'])).ran).toBe(1);
  });

  it('runs when the studio cannot say what it has: no list, an empty list, or one still loading', async () => {
    expect((await run('drawQuizCard', undefined)).ran).toBe(1);
    expect((await run('drawQuizCard', [])).ran).toBe(1);
    expect((await run('drawQuizCard', Object.assign([{ name: 'drawSunburst' }], { pending: true }))).ran).toBe(1);
  });

  it('a generator defined as an app method (the custom draw contract) is in no list, and still runs', async () => {
    expect((await run('drawQuizCard', [{ name: 'drawSunburst' }], () => undefined)).ran).toBe(1);
    // The custom route is the batch op, which takes any name: the same exemption is in its code.
    const batch = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'execute_generator', generatorName: 'drawMyArt' }] } as never);
    expect(batch).toContain(`typeof app["drawMyArt"] !== 'function'`);
    expect(batch).toContain('It is not a built-in name');
    expect(batch).not.toContain('the list this server ships');
  });

  it('the batch op refuses it too', () => {
    const code = codeGenerator.generateAgentBatchExecute({ operations: [{ type: 'execute_generator', generatorName: 'drawQuizCard' }] } as never);
    expect(code).toContain('has no generator');
  });
});
