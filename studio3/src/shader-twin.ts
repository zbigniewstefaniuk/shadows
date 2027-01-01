import { SHADER_CHECK_MS } from './constants.ts';

export interface LinkedProgram {
  readonly handle: WebGLProgram;
  readonly shaders: readonly WebGLShader[];
}

export async function linkWithTwin(gl: WebGL2RenderingContext, link: () => LinkedProgram): Promise<LinkedProgram> {
  const program = link();
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (!parallel) return program;
  const twin = link();
  while (!gl.getProgramParameter(twin.handle, parallel.COMPLETION_STATUS_KHR)) {
    await new Promise(resolve => setTimeout(resolve, SHADER_CHECK_MS));
  }
  gl.deleteProgram(twin.handle);
  for (const shader of twin.shaders) gl.deleteShader(shader);
  return program;
}
