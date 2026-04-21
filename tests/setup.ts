/**
 * Vitest setup — runs once before the test suite.
 * Adds jest-dom matchers, suppresses known-noisy console warnings from
 * three.js that aren't signal in tests.
 */
import "@testing-library/jest-dom/vitest";

// Stub IndexedDB for test environment — jsdom doesn't ship it.
if (!globalThis.indexedDB) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).indexedDB = { open: () => ({}) };
}
