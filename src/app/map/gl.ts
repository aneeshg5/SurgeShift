import { MercatorCoordinate } from 'maplibre-gl'

/** Positions are kept relative to this point, because 32-bit numbers are too coarse for the globe. */
export const CENTER = MercatorCoordinate.fromLngLat([-88.23, 40.11])
export const UNITS_PER_METER = CENTER.meterInMercatorCoordinateUnits()

export function compile(
  gl: WebGL2RenderingContext,
  vertex: string,
  fragment: string,
): WebGLProgram {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(`Map shader: ${gl.getShaderInfoLog(shader)}`)
    }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Map shader: ${gl.getProgramInfoLog(program)}`)
  }
  return program
}

/** The map's projection matrix, moved to CENTER in double precision. */
export function centeredMatrix(matrix: ArrayLike<number>): Float32Array {
  const out = new Float32Array(16)
  for (let i = 0; i < 16; i++) out[i] = matrix[i]!
  for (let row = 0; row < 4; row++) {
    out[12 + row] = matrix[row]! * CENTER.x + matrix[4 + row]! * CENTER.y + matrix[12 + row]!
  }
  return out
}

/** Points toward the sun, in meters east, north and up. */
export function sunDirection(azimuthDegrees: number): [number, number, number] {
  const azimuth = (azimuthDegrees * Math.PI) / 180
  return [Math.sin(azimuth) * 0.8, Math.cos(azimuth) * 0.8, 0.6]
}
