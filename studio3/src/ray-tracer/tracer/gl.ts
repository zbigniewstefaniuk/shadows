export type UniformValue = number | readonly number[];
export type Uniforms = Readonly<Record<string, UniformValue>>;

interface UniformSlot {
  readonly location: WebGLUniformLocation;
  readonly type: number;
}

export interface Program {
  readonly handle: WebGLProgram;
  readonly slots: ReadonlyMap<string, UniformSlot>;
}

export interface Target {
  readonly frame: WebGLFramebuffer;
  readonly textures: readonly WebGLTexture[];
  readonly width: number;
  readonly height: number;
}

export interface TextureUse {
  readonly uniform: string;
  readonly texture: WebGLTexture;
  readonly kind: number;
}

const COMPILE_CHECK_MS = 20;

export function openContext(canvas: HTMLCanvasElement): WebGL2RenderingContext {
  const gl = canvas.getContext('webgl2', {
    powerPreference: 'high-performance',
    antialias: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) throw new Error('This browser has no WebGL 2');
  for (const name of ['EXT_color_buffer_float', 'EXT_float_blend', 'OES_texture_float_linear']) {
    if (!gl.getExtension(name)) throw new Error(`The graphics card does not support ${name}`);
  }
  return gl;
}

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('The graphics card was reset');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function readSlots(gl: WebGL2RenderingContext, handle: WebGLProgram): ReadonlyMap<string, UniformSlot> {
  const slots = new Map<string, UniformSlot>();
  const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(handle, index);
    const location = info && gl.getUniformLocation(handle, info.name);
    if (location) slots.set(info.name.replace('[0]', ''), { location, type: info.type });
  }
  return slots;
}

export async function buildProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): Promise<Program> {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const handle = gl.createProgram();
  const shaders = [compileShader(gl, gl.VERTEX_SHADER, vertex), compileShader(gl, gl.FRAGMENT_SHADER, fragment)];
  for (const shader of shaders) gl.attachShader(handle, shader);
  gl.linkProgram(handle);
  const isCompiled = () => !parallel || Boolean(gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR));
  while (!isCompiled()) await new Promise(resolve => setTimeout(resolve, COMPILE_CHECK_MS));
  if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
    const reasons = shaders.map(shader => gl.getShaderInfoLog(shader) ?? '').join('\n');
    throw new Error(`A shader did not compile: ${reasons} ${gl.getProgramInfoLog(handle) ?? ''}`);
  }
  return { handle, slots: readSlots(gl, handle) };
}

export function setUniforms(gl: WebGL2RenderingContext, program: Program, values: Uniforms): void {
  for (const [name, value] of Object.entries(values)) {
    const slot = program.slots.get(name);
    if (!slot) continue;
    if (typeof value === 'number') {
      if (slot.type === gl.FLOAT) gl.uniform1f(slot.location, value);
      else gl.uniform1i(slot.location, value);
    } else if (slot.type === gl.FLOAT) gl.uniform1fv(slot.location, value);
    else if (slot.type === gl.FLOAT_VEC2) gl.uniform2fv(slot.location, value);
    else gl.uniform3fv(slot.location, value);
  }
}

export function bindTextures(gl: WebGL2RenderingContext, program: Program, textures: readonly TextureUse[]): void {
  textures.forEach((use, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(use.kind, use.texture);
    setUniforms(gl, program, { [use.uniform]: unit });
  });
}

export function setSampling(gl: WebGL2RenderingContext, kind: number, shrink: number, wrap: number): void {
  gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, shrink);
  gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(kind, gl.TEXTURE_WRAP_T, wrap);
  if (kind === gl.TEXTURE_3D) gl.texParameteri(kind, gl.TEXTURE_WRAP_R, wrap);
}

interface TargetShape {
  readonly width: number;
  readonly height: number;
  readonly format: number;
  readonly count: number;
}

export function createTarget(gl: WebGL2RenderingContext, shape: TargetShape): Target {
  const frame = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  const textures = Array.from({ length: shape.count }, (_, index) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, shape.format, shape.width, shape.height);
    setSampling(gl, gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + index, gl.TEXTURE_2D, texture, 0);
    return texture;
  });
  gl.drawBuffers(textures.map((_, index) => gl.COLOR_ATTACHMENT0 + index));
  return { frame, textures, width: shape.width, height: shape.height };
}

export function deleteTarget(gl: WebGL2RenderingContext, target: Target): void {
  for (const texture of target.textures) gl.deleteTexture(texture);
  gl.deleteFramebuffer(target.frame);
}

export function firstTexture(target: Target): WebGLTexture {
  const [texture] = target.textures;
  if (!texture) throw new Error('A target needs a texture');
  return texture;
}

export function drawScreen(gl: WebGL2RenderingContext, program: Program, target: Target | null): void {
  gl.useProgram(program.handle);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target?.frame ?? null);
  gl.viewport(0, 0, target?.width ?? gl.drawingBufferWidth, target?.height ?? gl.drawingBufferHeight);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
