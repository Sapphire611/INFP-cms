// Adapted from https://reactbits.dev/backgrounds/gradient-waves (see gradient-waves.LICENSE.md)
import { CAMERA_HEIGHT } from "./ocean-shaders";

export const ocean = {
  horizon: [30 / 255, 58 / 255, 138 / 255],
  wave: [56 / 255, 189 / 255, 248 / 255],
  crest: [224 / 255, 242 / 255, 254 / 255],
  speed: 0.5,
  amplitude: 1.8,
  waveScale: 0.9,
  waveRatio: 0.9,
  swell: 25,
  turbulence: 28,
  tilt: (40 * Math.PI) / 180,
  zoom: 1,
  height: 5.5,
  fogDepth: 15,
  relief: 1,
  lightAngle: (150 * Math.PI) / 180,
  sheen: 0,
  brightness: 1,
  opacity: 1,
  grain: 0.2,
  steps: 84,
  parallaxStrength: 0.5,
  mouseStrength: 0.6,
};
interface View {
  zoom: number;
  tilt: number;
  height: number;
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
};

const rayAt = (point: number[], aspect: number, s: View, look: number[]) => {
  const uvx = (point[0] - 0.5) * aspect;
  const uvy = point[1] - 0.5;
  const vfov = Math.PI / 2.3 / Math.max(s.zoom, 0.05);
  const length = Math.hypot(uvx, uvy);
  const turn = vfov * length;
  let dir = [0, -Math.sin(turn), -Math.cos(turn)];
  const nx = length > 1e-5 ? uvx / length : 1;
  const ny = length > 1e-5 ? uvy / length : 0;
  dir = [nx * dir[0] + ny * dir[1], -ny * dir[0] + nx * dir[1], dir[2]];
  const pitch = s.tilt + look[1];
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  dir = [cp * dir[0] - sp * dir[2], dir[1], sp * dir[0] + cp * dir[2]];
  const cy = Math.cos(look[0]);
  const sy = Math.sin(look[0]);
  dir = [cy * dir[0] - sy * dir[1], sy * dir[0] + cy * dir[1], dir[2]];
  return dir;
};

export const groundAt = (point: number[], aspect: number, s: View, look: number[]) => {
  const dir = rayAt(point, aspect, s, look);
  if (dir[2] > -0.02) return null;
  const travel = (CAMERA_HEIGHT - s.height) / -dir[2];
  return [dir[0] * travel, dir[1] * travel];
};
