// Dev-only logger. In production builds, dead-code elimination removes
// the call bodies entirely when NODE_ENV === "production".

const isDev =
  typeof process !== "undefined" &&
  process.env.NODE_ENV !== "production";

export const log = {
  info: (...args: unknown[]) => {
    if (isDev) console.log(...args);
  },
  warn: (...args: unknown[]) => {
    if (isDev) console.warn(...args);
  },
  error: (...args: unknown[]) => {
    console.error(...args);
  },
};
