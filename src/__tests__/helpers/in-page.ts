/**
 * Runs page code the way the browser does: its value is the value of its last statement. The code goes in as a value and is never pasted
 * into other code, so a test makes no second piece of code out of a first.
 */
export function inPage(code: string, scope: Record<string, unknown>): any {
  const names = Object.keys(scope);
  return new Function(...names, '__code', 'return eval(__code)')(...names.map((n) => scope[n]), code);
}

const Async = (async () => undefined).constructor as FunctionConstructor;

/** Whether page code is JavaScript at all: throws the syntax error when it is not. A bare `await` is one, unless the page awaits the code. */
export function parsesAsPage(code: string, awaited = false): void {
  // eslint-disable-next-line no-new
  new (awaited ? Async : Function)('app', 'paper', 'window', code);
}

/** Runs page code as the body of a function, for code whose value is a `return`. */
export function inPageBody(code: string, scope: Record<string, unknown>): Promise<any> {
  const names = Object.keys(scope);
  return new Async(...names, code)(...names.map((n) => scope[n]));
}
