declare module 'node:fs' {
  export function existsSync(p: string): boolean;
  export function readFileSync(p: string, encoding: 'utf-8'): string;
  export function readFileSync(p: string): {
    readUInt32LE(offset: number): number;
    subarray(start: number, end: number): { toString(enc: string): string };
  };
}

declare module 'node:path' {
  export function resolve(...paths: string[]): string;
}

declare const process: { cwd(): string };
