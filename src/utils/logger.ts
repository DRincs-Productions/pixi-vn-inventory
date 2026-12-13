const PREFIX = "[Pixi'VN Inventory]";

export const logger = {
    warn: (message: string, ...args: unknown[]) => console.warn(`${PREFIX} ${message}`, ...args),
    error: (message: string, ...args: unknown[]) => console.error(`${PREFIX} ${message}`, ...args),
};
