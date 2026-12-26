/** The iPhone and Android apps (mobile/): the same game packed into the app, plus a few things only native code can do. In a browser NATIVE is false. */
export const NATIVE = typeof __IOS__ !== 'undefined' && __IOS__;
export const ANDROID = NATIVE && globalThis.Capacitor?.getPlatform?.() === 'android';
export const APP_URL = 'midbargp://auth/';
/** a method of GpPlugin.swift and GpPlugin.java; a refusal by the player comes back as an error with code 'cancelled' */
export const native = (method, options = {}) => { const C = globalThis.Capacitor; return C?.nativePromise ? C.nativePromise('Gp', method, options) : Promise.reject(new Error('no app')); };
let last = 0, was = 0;
/** a knock in the hands when the car hits something; the strength follows the blow */
export function feel(car) { if (!NATIVE) return; const v = car.impact || 0, t = performance.now(); if (v > 1.2 && v > was && t - last > 160) { last = t; native('tap', { force: Math.min(1, v / 10) }).catch(() => {}); } was = v; }
