import type { CameraState } from './types';

export const STAGE_LEFT = -640;
export const STAGE_RIGHT = 640;
export const STAGE_WIDTH = STAGE_RIGHT - STAGE_LEFT; // 1280 world units
export const BASE_VIEW_WIDTH = 900;
export const BASE_VIEW_HEIGHT = 506;

export function createCamera(): CameraState {
  return {
    x: 0,
    y: -115,
    zoom: 1.0,
    targetX: 0,
    targetY: -115,
    targetZoom: 1.0,
    trauma: 0,
    shakeX: 0,
    shakeY: 0,
    shakeDirX: 1,
    shakeDirY: 0,
    focusActive: false,
    focusX: 0,
    focusY: -80,
    focusZoom: 1.0,
  };
}

export function setCameraImpactFocus(
  cam: CameraState,
  impactX: number,
  impactY: number,
  zoom = 1.25
): void {
  cam.focusActive = true;
  cam.focusX = impactX;
  cam.focusY = impactY;
  cam.focusZoom = zoom;
}

export function clearCameraImpactFocus(cam: CameraState): void {
  cam.focusActive = false;
  cam.focusZoom = 1.0;
}

export function addCameraShake(
  cam: CameraState,
  amount: number,
  dirX = 0,
  dirY = 0
): void {
  cam.trauma = Math.min(1, cam.trauma + amount);
  if (dirX !== 0 || dirY !== 0) {
    const len = Math.hypot(dirX, dirY) || 1;
    cam.shakeDirX = dirX / len;
    cam.shakeDirY = dirY / len;
  }
}

export function updateCamera(
  cam: CameraState,
  p1X: number,
  p1Y: number,
  p2X: number,
  p2Y: number,
  worldTime: number,
  isTitleTour = false
): void {
  if (cam.focusActive) {
    // Dramatic Slow-Mo K.O. Finisher: smoothly lerp zoom by 1.25x onto (impactX, impactY)
    cam.targetZoom = cam.focusZoom;
    const visibleHalfW = (BASE_VIEW_WIDTH / cam.targetZoom) * 0.5;
    const maxPanX = Math.max(0, STAGE_WIDTH * 0.5 - visibleHalfW + 140);
    cam.targetX = clamp(cam.focusX, -maxPanX, maxPanX);
    cam.targetY = clamp(cam.focusY - 12, -190, -55);
  } else if (isTitleTour) {
    // Gentle cinematic canteen parallax tour on title screen
    cam.targetX = Math.sin(worldTime * 0.28) * 140;
    cam.targetY = -125 + Math.cos(worldTime * 0.2) * 8;
    cam.targetZoom = 1.04 + Math.sin(worldTime * 0.16) * 0.03;
  } else {
    const midX = (p1X + p2X) * 0.5;
    const minY = Math.min(p1Y, p2Y);
    const dist = Math.abs(p1X - p2X);

    // Dynamic zoom: zoom in slightly on close neutrals, zoom out smoothly when separated
    const desiredZoom = clamp(1.16 - (dist - 210) * 0.00042, 0.94, 1.16);
    cam.targetZoom = desiredZoom;
    cam.targetY = -104 + minY * 0.22;

    // Clamp targetX strictly so background stage edges are never exposed
    const visibleHalfW = (BASE_VIEW_WIDTH / desiredZoom) * 0.5;
    const maxPanX = Math.max(0, STAGE_WIDTH * 0.5 - visibleHalfW + 140);
    cam.targetX = clamp(midX, -maxPanX, maxPanX);
  }

  // Smooth exponential damping (slightly snappier during dramatic K.O. focus zoom)
  const posLerp = cam.focusActive ? 0.16 : 0.1;
  const zoomLerp = cam.focusActive ? 0.14 : 0.08;
  cam.x += (cam.targetX - cam.x) * posLerp;
  cam.y += (cam.targetY - cam.y) * posLerp;
  cam.zoom += (cam.targetZoom - cam.zoom) * zoomLerp;

  // Directional decaying micro-shake (trauma^2)
  if (cam.trauma > 0.001) {
    const shakeMag = cam.trauma * cam.trauma * 15;
    const osc = Math.sin(worldTime * 78);
    const jitterX = (Math.sin(worldTime * 113) * 0.45 + cam.shakeDirX * 0.55) * osc;
    const jitterY = (Math.cos(worldTime * 97) * 0.5 + cam.shakeDirY * 0.5) * osc;
    cam.shakeX = jitterX * shakeMag;
    cam.shakeY = jitterY * shakeMag * 0.7;
    cam.trauma = Math.max(0, cam.trauma - 0.055);
  } else {
    cam.trauma = 0;
    cam.shakeX = 0;
    cam.shakeY = 0;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}
