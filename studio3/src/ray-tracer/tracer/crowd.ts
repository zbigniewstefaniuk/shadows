import { CROWD } from '../constants.ts';
import { setSampling } from './gl.ts';

type Hand = 'open' | 'fist' | 'victory';

interface Rhythm {
  readonly reach: number;
  readonly turns: number;
}

interface Point {
  readonly x: number;
  readonly y: number;
}

interface Person {
  readonly x: number;
  readonly shoulders: number;
  readonly size: number;
  readonly hair: number;
  readonly sway: Rhythm;
  readonly bob: Rhythm;
}

interface Arm {
  readonly person: Person;
  readonly side: number;
  readonly lean: number;
  readonly bend: number;
  readonly wave: Rhythm;
  readonly hand: Hand;
}

type Between = (low: number, high: number) => number;

const HANDS: readonly Hand[] = ['fist', 'open', 'victory', 'fist'];
const FINGERS = { open: [-0.27, -0.09, 0.09, 0.27], victory: [-0.2, 0.2], fist: [] } as const;
const STILL: Rhythm = { reach: 0, turns: 1 };

function createBetween(): Between {
  let state: number = CROWD.seed;
  return (low, high) => {
    state = (state * 16807) % 2147483647;
    return low + ((high - low) * state) / 2147483647;
  };
}

const rhythm = (between: Between, reach: number, slowest: number, fastest: number): Rhythm => ({
  reach: between(-reach, reach),
  turns: Math.round(between(slowest, fastest)),
});

const offsetAt = ({ reach, turns }: Rhythm, share: number): number => reach * Math.cos(Math.PI * turns * share);

const beyond = (from: Point, angle: number, length: number): Point => ({
  x: from.x + Math.sin(angle) * length,
  y: from.y + Math.cos(angle) * length,
});

function createPeople(between: Between, width: number): readonly Person[] {
  const spacing = width / CROWD.people;
  const edge: Person = { x: 0, shoulders: 0.14, size: 1, hair: 0, sway: STILL, bob: STILL };
  const inner = Array.from({ length: CROWD.people - 1 }, (_, index) => ({
    x: (index + 1 + between(-0.24, 0.24)) * spacing,
    shoulders: between(0.02, 0.24),
    size: between(0.88, 1.1),
    hair: between(-1, 1),
    sway: rhythm(between, 0.03, 2, 5),
    bob: rhythm(between, 0.022, 4, 8),
  }));
  return [edge, ...inner, { ...edge, x: width }];
}

function createArms(between: Between, people: readonly Person[]): readonly Arm[] {
  const inner = people.slice(1, -1);
  return Array.from({ length: CROWD.raisedArms }, (_, index) => {
    const side = index % 2 === 0 ? 1 : -1;
    return {
      person: inner[Math.floor((index * inner.length) / CROWD.raisedArms)],
      side,
      lean: side * between(0.05, 0.75),
      bend: -side * between(0.1, 1.1),
      wave: rhythm(between, 0.2, 4, 8),
      hand: HANDS[index % HANDS.length],
    };
  });
}

const placeOf = ({ x, shoulders, sway, bob }: Person, share: number): Point => ({
  x: x + offsetAt(sway, share),
  y: shoulders + offsetAt(bob, share),
});

function fillEllipse(context: CanvasRenderingContext2D, center: Point, across: number, up: number, turn = 0) {
  context.beginPath();
  context.ellipse(center.x, center.y, across, up, turn, 0, 2 * Math.PI);
  context.fill();
}

function drawLimb(context: CanvasRenderingContext2D, from: Point, to: Point, thickness: number) {
  context.lineWidth = thickness;
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.lineTo(to.x, to.y);
  context.stroke();
}

function drawPerson(context: CanvasRenderingContext2D, person: Person, share: number) {
  const { size, hair } = person;
  const place = placeOf(person, share);
  const head = { x: place.x, y: place.y + 0.23 * size };
  fillEllipse(context, { x: place.x, y: place.y - 0.13 }, 0.225 * size, 0.18);
  drawLimb(context, place, head, 0.105 * size);
  fillEllipse(context, head, 0.079 * size, 0.108 * size);
  if (hair > 0.35) fillEllipse(context, { x: head.x, y: head.y - 0.035 }, 0.1 * size, 0.125 * size);
  if (hair < -0.55) fillEllipse(context, { x: head.x + 0.02, y: head.y + 0.115 * size }, 0.04, 0.036);
}

function drawHand(context: CanvasRenderingContext2D, wrist: Point, angle: number, { hand, side, person }: Arm) {
  const { size } = person;
  const palm = beyond(wrist, angle, 0.04 * size);
  fillEllipse(context, palm, 0.035 * size, 0.043 * size, -angle);
  drawLimb(context, wrist, beyond(palm, angle - side * 0.8, 0.048 * size), 0.018 * size);
  for (const spread of FINGERS[hand]) {
    const knuckle = beyond(palm, angle + spread * 2.4, 0.03 * size);
    drawLimb(context, knuckle, beyond(knuckle, angle + spread, 0.062 * size), 0.015 * size);
  }
}

function drawArm(context: CanvasRenderingContext2D, arm: Arm, share: number) {
  const { person, side, lean, bend, wave } = arm;
  const { size } = person;
  const place = placeOf(person, share);
  const moved = offsetAt(wave, share);
  const shoulder = { x: place.x + side * 0.16 * size, y: place.y - 0.01 };
  const elbow = beyond(shoulder, lean + 0.4 * moved, 0.27 * size);
  const angle = lean + bend + moved;
  const wrist = beyond(elbow, angle, 0.24 * size);
  drawLimb(context, shoulder, elbow, 0.08 * size);
  drawLimb(context, elbow, wrist, 0.055 * size);
  drawHand(context, wrist, angle, arm);
}

export function createCrowdTexture(gl: WebGL2RenderingContext): Promise<WebGLTexture> {
  const { width, height, frames, pixelsPerMeter } = CROWD;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot draw the crowd');
  const between = createBetween();
  const people = createPeople(between, width / pixelsPerMeter);
  const arms = createArms(between, people);
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 6, gl.R8, width, height, frames);
  context.lineCap = 'round';
  context.strokeStyle = '#fff';
  for (let frame = 0; frame < frames; frame++) {
    const share = frame / (frames - 1);
    context.resetTransform();
    context.fillStyle = '#000';
    context.fillRect(0, 0, width, height);
    context.fillStyle = '#fff';
    context.setTransform(pixelsPerMeter, 0, 0, -pixelsPerMeter, 0, height);
    for (const person of people) drawPerson(context, person, share);
    for (const arm of arms) drawArm(context, arm, share);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, frame, width, height, 1, gl.RED, gl.UNSIGNED_BYTE, canvas);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  setSampling(gl, gl.TEXTURE_2D_ARRAY, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  return Promise.resolve(texture);
}
