/**
 * The part of Node's built-in `node:sqlite` module that the tests use. Node's own type package is left out
 * of this project on purpose, because its globals clash with the Workers runtime types.
 */
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): { all(...bindings: (string | number | null)[]): unknown[] };
  }
}
