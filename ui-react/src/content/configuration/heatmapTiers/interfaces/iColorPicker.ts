export interface Color {
  hsl: Hsl
  hex: string
  rgb: Rgb
  hsv: Hsv
  oldHue: number
}

interface Hsv {
  h: number
  s: number
  v: number
  a: number
}

interface Rgb {
  r: number
  g: number
  b: number
  a: number
}

interface Hsl {
  h: number
  s: number
  l: number
  a: number
}
