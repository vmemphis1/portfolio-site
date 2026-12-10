/**
 * Stand-in for the `cloudflare:workers` module, which only exists inside the Workers runtime.
 * vitest.config.ts points imports of that module here.
 */
export class DurableObject<Env = unknown> {
  protected ctx: DurableObjectState;
  protected env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }
}
