import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

interface HSLColor {
  h: number
  s: number
  l: number
}

interface RGBColor {
  r: number
  g: number
  b: number
}

interface ColorPalette {
  name: string
  description: string
  colors: Array<{ hex: string; name: string; role: string; theory: string }>
}

function normalizeHex(hex: string) {
  let normalized = hex.trim().replace(/^#/, '')
  if (normalized.length === 3) {
    normalized = normalized
      .split('')
      .map((char) => char + char)
      .join('')
  }
  return '#' + normalized.toUpperCase()
}

const isValidHex = (hex: string) => /^#[0-9A-F]{6}$/i.test(hex)

function hexToRGB(hex: string): RGBColor {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  }
}

function hexToHSL(hex: string): HSLColor {
  const { r, g, b } = hexToRGB(hex)
  const rNorm = r / 255
  const gNorm = g / 255
  const bNorm = b / 255
  const max = Math.max(rNorm, gNorm, bNorm)
  const min = Math.min(rNorm, gNorm, bNorm)
  const delta = max - min
  let h = 0
  let s = 0
  const l = (max + min) / 2

  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
    if (max === rNorm) h = ((gNorm - bNorm) / delta + (gNorm < bNorm ? 6 : 0)) / 6
    else if (max === gNorm) h = ((bNorm - rNorm) / delta + 2) / 6
    else h = ((rNorm - gNorm) / delta + 4) / 6
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

function HSLToHex(h: number, s: number, l: number) {
  const hNorm = h / 360
  const sNorm = s / 100
  const lNorm = l / 100
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm
  const x = c * (1 - Math.abs(((hNorm * 6) % 2) - 1))
  const m = lNorm - c / 2

  let r = 0
  let g = 0
  let b = 0
  if (hNorm < 1 / 6) [r, g, b] = [c, x, 0]
  else if (hNorm < 2 / 6) [r, g, b] = [x, c, 0]
  else if (hNorm < 3 / 6) [r, g, b] = [0, c, x]
  else if (hNorm < 4 / 6) [r, g, b] = [0, x, c]
  else if (hNorm < 5 / 6) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]

  const toHex = (value: number) =>
    Math.round((value + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase()
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToHSV(hex: string) {
  const { r, g, b } = hexToRGB(hex)
  const rNorm = r / 255
  const gNorm = g / 255
  const bNorm = b / 255
  const max = Math.max(rNorm, gNorm, bNorm)
  const min = Math.min(rNorm, gNorm, bNorm)
  const delta = max - min
  let h = 0
  let s = 0
  const v = max

  if (delta !== 0) {
    s = delta / max
    if (max === rNorm) h = ((gNorm - bNorm) / delta + (gNorm < bNorm ? 6 : 0)) / 6
    else if (max === gNorm) h = ((bNorm - rNorm) / delta + 2) / 6
    else h = ((rNorm - gNorm) / delta + 4) / 6
  }

  const H = Math.round(h * 360)
  const S = Math.round(s * 100)
  const V = Math.round(v * 100)
  return { h: H, s: S, v: V, string: `hsv(${H}, ${S}%, ${V}%)` }
}

function hexToCMYK(hex: string) {
  const { r, g, b } = hexToRGB(hex)
  const rNorm = r / 255
  const gNorm = g / 255
  const bNorm = b / 255
  const k = 1 - Math.max(rNorm, gNorm, bNorm)
  const c = k === 1 ? 0 : (1 - rNorm - k) / (1 - k)
  const m = k === 1 ? 0 : (1 - gNorm - k) / (1 - k)
  const y = k === 1 ? 0 : (1 - bNorm - k) / (1 - k)
  const C = Math.round(c * 100)
  const M = Math.round(m * 100)
  const Y = Math.round(y * 100)
  const K = Math.round(k * 100)
  return { c: C, m: M, y: Y, k: K, string: `cmyk(${C}%, ${M}%, ${Y}%, ${K}%)` }
}

function hexToLAB(hex: string) {
  const { r, g, b } = hexToRGB(hex)
  const toLinear = (value: number) => {
    const norm = value / 255
    return norm > 0.04045 ? Math.pow((norm + 0.055) / 1.055, 2.4) : norm / 12.92
  }
  const rNorm = toLinear(r)
  const gNorm = toLinear(g)
  const bNorm = toLinear(b)
  const x = (rNorm * 0.4124 + gNorm * 0.3576 + bNorm * 0.1805) / 0.95047
  const y = rNorm * 0.2126 + gNorm * 0.7152 + bNorm * 0.0722
  const z = (rNorm * 0.0193 + gNorm * 0.1192 + bNorm * 0.9505) / 1.08883
  const f = (value: number) => (value > 0.008856 ? Math.pow(value, 1 / 3) : 7.787 * value + 16 / 116)
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)
  const L = Math.round(116 * fy - 16)
  const A = Math.round(500 * (fx - fy))
  const B = Math.round(200 * (fy - fz))
  return { l: L, a: A, b: B, string: `lab(${L}, ${A}, ${B})` }
}

function getBrightness(hex: string) {
  const { r, g, b } = hexToRGB(hex)
  return (r * 299 + g * 587 + b * 114) / 1000
}

function getContrastRatio(color1: string, color2: string) {
  const getLuminance = (hex: string) => {
    const { r, g, b } = hexToRGB(hex)
    const [rs, gs, bs] = [r, g, b].map((c) => {
      const norm = c / 255
      return norm <= 0.03928 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4)
    })
    return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs
  }
  const lum1 = getLuminance(color1)
  const lum2 = getLuminance(color2)
  const brightest = Math.max(lum1, lum2)
  const darkest = Math.min(lum1, lum2)
  return Math.round(((brightest + 0.05) / (darkest + 0.05)) * 100) / 100
}

function getAccessibilityInfo(hex: string) {
  const whiteContrast = getContrastRatio(hex, '#FFFFFF')
  const blackContrast = getContrastRatio(hex, '#000000')
  return {
    aaNormal: whiteContrast >= 4.5 || blackContrast >= 4.5,
    aaLarge: whiteContrast >= 3 || blackContrast >= 3,
    aaaNormal: whiteContrast >= 7 || blackContrast >= 7,
    aaaLarge: whiteContrast >= 4.5 || blackContrast >= 4.5,
    bestTextColor: whiteContrast > blackContrast ? '#FFFFFF' : '#000000',
  }
}

function getColorName(hex: string) {
  const { r, g, b } = hexToRGB(hex)
  const total = r + g + b
  if (total < 100) return '深色系'
  if (total > 600) return '浅色系'
  const max = Math.max(r, g, b)
  if (max === r && r > g && r > b) return '红色系'
  if (max === g && g > r && g > b) return '绿色系'
  if (max === b && b > r && b > g) return '蓝色系'
  if (r > 200 && g > 200 && b < 100) return '黄色系'
  if (r > 200 && g < 100 && b > 200) return '品红系'
  if (r < 100 && g > 200 && b > 200) return '青色系'
  return '中性色系'
}

function generateRandomColor() {
  return `#${[0, 1, 2]
    .map(() =>
      Math.floor(Math.random() * 256)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase(),
    )
    .join('')}`
}

function convertColorFormats(hex: string) {
  const rgb = hexToRGB(hex)
  const hsl = hexToHSL(hex)
  return {
    hex,
    name: getColorName(hex),
    rgb: { ...rgb, string: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` },
    hsl: { ...hsl, string: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` },
    hsv: hexToHSV(hex),
    cmyk: hexToCMYK(hex),
    lab: hexToLAB(hex),
    brightness: getBrightness(hex),
    contrast: {
      white: getContrastRatio(hex, '#FFFFFF'),
      black: getContrastRatio(hex, '#000000'),
    },
    accessibility: getAccessibilityInfo(hex),
    complementary: HSLToHex((hsl.h + 180) % 360, hsl.s, hsl.l),
    analogous: [HSLToHex((hsl.h - 30 + 360) % 360, hsl.s, hsl.l), HSLToHex((hsl.h + 30) % 360, hsl.s, hsl.l)],
    triadic: [HSLToHex((hsl.h + 120) % 360, hsl.s, hsl.l), HSLToHex((hsl.h + 240) % 360, hsl.s, hsl.l)],
  }
}

function isWarmColor(hue: number) {
  return (hue >= 0 && hue <= 60) || (hue >= 300 && hue <= 360)
}

function isCoolColor(hue: number) {
  return hue >= 120 && hue <= 270
}

function constrainToWarmRange(hue: number) {
  const normalized = ((hue % 360) + 360) % 360
  if (normalized > 60 && normalized < 300) return normalized > 180 ? 300 : 60
  return normalized
}

function constrainToCoolRange(hue: number) {
  const normalized = ((hue % 360) + 360) % 360
  if (normalized < 120 || normalized > 270) return normalized < 120 ? 120 : 270
  return normalized
}

function generateColorPalettes(baseHex: string, baseHSL: HSLColor): ColorPalette[] {
  const palettes: ColorPalette[] = []
  const { h, s, l } = baseHSL

  palettes.push({
    name: '单色配色',
    description: '基于同一色相，通过调整明度和饱和度创建的和谐配色方案，适合营造统一、专业的视觉效果',
    colors: [
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex(h, s, Math.max(10, l - 30)), name: '深色变体', role: 'dark', theory: '降低明度' },
      { hex: HSLToHex(h, s, Math.min(90, l + 20)), name: '浅色变体', role: 'light', theory: '提高明度' },
      { hex: HSLToHex(h, Math.max(10, s - 20), l), name: '柔和变体', role: 'muted', theory: '降低饱和度' },
      { hex: HSLToHex(h, Math.min(100, s + 15), l), name: '鲜艳变体', role: 'vibrant', theory: '提高饱和度' },
    ],
  })

  const complementaryHue = (h + 180) % 360
  palettes.push({
    name: '互补配色',
    description: '使用色轮上相对的颜色，创造强烈对比和视觉冲击力，适用于需要突出重点的设计',
    colors: [
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex(complementaryHue, s, l), name: '互补色', role: 'complementary', theory: '色轮对面 +180°' },
      { hex: HSLToHex(h, s, Math.min(90, l + 25)), name: '主色浅调', role: 'primary-light', theory: '主色提高明度' },
      {
        hex: HSLToHex(complementaryHue, s, Math.min(90, l + 25)),
        name: '互补色浅调',
        role: 'complementary-light',
        theory: '互补色提高明度',
      },
    ],
  })

  palettes.push({
    name: '邻近配色',
    description: '使用色轮上相邻的颜色，创造自然和谐的渐变效果，常见于自然景观中',
    colors: [
      { hex: HSLToHex((h - 30 + 360) % 360, s, l), name: '邻近色1', role: 'analogous-1', theory: '色相 -30°' },
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex((h + 30) % 360, s, l), name: '邻近色2', role: 'analogous-2', theory: '色相 +30°' },
      { hex: HSLToHex((h + 60) % 360, s, l), name: '邻近色3', role: 'analogous-3', theory: '色相 +60°' },
    ],
  })

  palettes.push({
    name: '三角配色',
    description: '在色轮上形成等边三角形的三种颜色，提供丰富对比的同时保持和谐平衡',
    colors: [
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex((h + 120) % 360, s, l), name: '三角色1', role: 'triadic-1', theory: '色相 +120°' },
      { hex: HSLToHex((h + 240) % 360, s, l), name: '三角色2', role: 'triadic-2', theory: '色相 +240°' },
    ],
  })

  palettes.push({
    name: '分裂互补配色',
    description: '使用互补色两侧的颜色，比纯互补配色更柔和，同时保持强烈的视觉对比',
    colors: [
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex((h + 150) % 360, s, l), name: '分裂互补色1', role: 'split-comp-1', theory: '互补色 -30°' },
      { hex: HSLToHex((h + 210) % 360, s, l), name: '分裂互补色2', role: 'split-comp-2', theory: '互补色 +30°' },
    ],
  })

  palettes.push({
    name: '四边形配色',
    description: '在色轮上形成正方形的四种颜色，提供最丰富的颜色变化，适合复杂的设计项目',
    colors: [
      { hex: baseHex, name: '主色', role: 'primary', theory: '基础色相' },
      { hex: HSLToHex((h + 90) % 360, s, l), name: '四边形色1', role: 'square-1', theory: '色相 +90°' },
      { hex: HSLToHex((h + 180) % 360, s, l), name: '四边形色2', role: 'square-2', theory: '色相 +180°' },
      { hex: HSLToHex((h + 270) % 360, s, l), name: '四边形色3', role: 'square-3', theory: '色相 +270°' },
    ],
  })

  palettes.push({
    name: 'Web 设计配色',
    description: '专为 Web 界面设计优化的配色方案，考虑了可访问性和用户体验',
    colors: [
      { hex: baseHex, name: '品牌主色', role: 'brand-primary', theory: '品牌识别色' },
      {
        hex: HSLToHex(h, Math.max(10, s - 15), Math.max(15, l - 20)),
        name: '按钮悬停',
        role: 'hover-state',
        theory: '主色加深变体',
      },
      {
        hex: HSLToHex(h, Math.max(5, s - 25), Math.min(95, l + 35)),
        name: '背景浅色',
        role: 'background',
        theory: '高明度低饱和度',
      },
      {
        hex: HSLToHex((h + 180) % 360, Math.min(100, s + 10), Math.max(20, l - 10)),
        name: '强调色',
        role: 'accent',
        theory: '互补色系强调',
      },
      { hex: '#6B7280', name: '文本辅助', role: 'text-secondary', theory: '中性灰色文本' },
    ],
  })

  if (isWarmColor(h)) {
    palettes.push({
      name: '暖色调配色',
      description: '基于暖色系的配色方案，营造温暖、活力和友好的氛围，适合餐饮、儿童产品等',
      colors: [
        { hex: baseHex, name: '主暖色', role: 'warm-primary', theory: '暖色系基调' },
        {
          hex: HSLToHex(constrainToWarmRange(h - 20), s, l),
          name: '暖色变体1',
          role: 'warm-variant-1',
          theory: '暖色范围内调整',
        },
        {
          hex: HSLToHex(constrainToWarmRange(h + 25), s, l),
          name: '暖色变体2',
          role: 'warm-variant-2',
          theory: '暖色范围内调整',
        },
        { hex: HSLToHex(h, s, Math.min(85, l + 20)), name: '暖色浅调', role: 'warm-tint', theory: '提高明度的暖色' },
      ],
    })
  }

  if (isCoolColor(h)) {
    palettes.push({
      name: '冷色调配色',
      description: '基于冷色系的配色方案，传达专业、冷静和可信赖的感觉，适合科技、医疗等行业',
      colors: [
        { hex: baseHex, name: '主冷色', role: 'cool-primary', theory: '冷色系基调' },
        {
          hex: HSLToHex(constrainToCoolRange(h - 25), s, l),
          name: '冷色变体1',
          role: 'cool-variant-1',
          theory: '冷色范围内调整',
        },
        {
          hex: HSLToHex(constrainToCoolRange(h + 20), s, l),
          name: '冷色变体2',
          role: 'cool-variant-2',
          theory: '冷色范围内调整',
        },
        { hex: HSLToHex(h, s, Math.min(85, l + 20)), name: '冷色浅调', role: 'cool-tint', theory: '提高明度的冷色' },
      ],
    })
  }

  return palettes
}

const ColorSchema = z.object({
  hex: z.string(),
  name: z.string(),
  rgb: z.object({ r: z.number().int(), g: z.number().int(), b: z.number().int(), string: z.string() }),
  hsl: z.object({ h: z.number().int(), s: z.number().int(), l: z.number().int(), string: z.string() }),
  hsv: z.object({ h: z.number().int(), s: z.number().int(), v: z.number().int(), string: z.string() }),
  cmyk: z.object({
    c: z.number().int(),
    m: z.number().int(),
    y: z.number().int(),
    k: z.number().int(),
    string: z.string(),
  }),
  lab: z.object({ l: z.number().int(), a: z.number().int(), b: z.number().int(), string: z.string() }),
  brightness: z.number(),
  contrast: z.object({ white: z.number(), black: z.number() }),
  accessibility: z.object({
    aaNormal: z.boolean(),
    aaLarge: z.boolean(),
    aaaNormal: z.boolean(),
    aaaLarge: z.boolean(),
    bestTextColor: z.string(),
  }),
  complementary: z.string(),
  analogous: z.array(z.string()),
  triadic: z.array(z.string()),
})

const PaletteSchema = z.object({
  input: z.object({
    hex: z.string(),
    rgb: z.object({ r: z.number().int(), g: z.number().int(), b: z.number().int() }),
    hsl: z.object({ h: z.number().int(), s: z.number().int(), l: z.number().int() }),
    name: z.string(),
  }),
  palettes: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      colors: z.array(z.object({ hex: z.string(), name: z.string(), role: z.string(), theory: z.string() })),
    }),
  ),
  metadata: z.object({
    colorTheory: z.string(),
    totalPalettes: z.number().int(),
    applications: z.array(z.string()),
  }),
})

const randomRoute = createRoute({
  method: 'get',
  path: '/tool/color/random',
  summary: '颜色转换与随机颜色',
  description: '生成随机颜色，或将指定 HEX 颜色转换为多种格式并给出配色建议。',
  request: {
    query: z.object({
      color: z.string().trim().optional().openapi({ description: '可选 HEX 颜色，如 #FF5733 或 FF5733' }),
    }),
  },
  responses: {
    200: {
      description: '颜色信息',
      content: {
        'application/json': { schema: z.object({ data: ColorSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: { description: '无效的颜色编码', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

const paletteRoute = createRoute({
  method: 'get',
  path: '/tool/color/palette',
  summary: '配色方案生成',
  description: '基于色彩理论为指定或随机颜色生成多种配色方案。',
  request: {
    query: z.object({
      color: z.string().trim().optional().openapi({ description: '可选 HEX 颜色，默认随机生成' }),
    }),
  },
  responses: {
    200: {
      description: '配色方案',
      content: {
        'application/json': { schema: z.object({ data: PaletteSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: { description: '无效的颜色编码', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

export const colorRouter = new OpenAPIHono<V3Env>()

colorRouter.openapi(randomRoute, async (c) => {
  const { color } = c.req.valid('query')
  const hex = color ? normalizeHex(color) : generateRandomColor()
  if (!isValidHex(hex)) {
    throw new HTTPException(400, { message: '无效的颜色编码。请提供有效的 HEX 颜色编码，例如：#FF5733 或 FF5733' })
  }
  const data = convertColorFormats(hex)

  return respondJson(c, data, {
    text: (value) =>
      [
        `颜色: ${value.hex} (${value.name})`,
        `RGB: ${value.rgb.string}`,
        `HSL: ${value.hsl.string}`,
        `HSV: ${value.hsv.string}`,
        `CMYK: ${value.cmyk.string}`,
        `LAB: ${value.lab.string}`,
        `亮度: ${value.brightness}`,
        `对比度 (白色): ${value.contrast.white}:1`,
        `对比度 (黑色): ${value.contrast.black}:1`,
        `最佳文字颜色: ${value.accessibility.bestTextColor}`,
        `互补色: ${value.complementary}`,
        `邻近色: ${value.analogous.join(', ')}`,
        `三角色: ${value.triadic.join(', ')}`,
      ].join('\n'),
    markdown: (value) =>
      `# 颜色信息\n\n## ${value.name}\n\n**HEX**: ${value.hex}\n\n**RGB**: ${value.rgb.string}\n\n**HSL**: ${value.hsl.string}\n\n**HSV**: ${value.hsv.string}\n\n**CMYK**: ${value.cmyk.string}\n\n**LAB**: ${value.lab.string}\n\n- 亮度: ${value.brightness}\n- 对比度（白色）: ${value.contrast.white}:1\n- 对比度（黑色）: ${value.contrast.black}:1\n- 最佳文字颜色: ${value.accessibility.bestTextColor}\n- 互补色: ${value.complementary}\n- 邻近色: ${value.analogous.join(', ')}\n- 三角色: ${value.triadic.join(', ')}`,
  })
})

colorRouter.openapi(paletteRoute, async (c) => {
  const { color } = c.req.valid('query')
  const hex = color ? normalizeHex(color) : generateRandomColor()
  if (!isValidHex(hex)) {
    throw new HTTPException(400, {
      message: 'color 参数不是有效的 HEX 颜色编码。请提供有效的 6 位或 3 位 HEX 编码，例如：#FF5733 或 FF5733',
    })
  }
  const baseColor = hexToHSL(hex)
  const palettes = generateColorPalettes(hex, baseColor)
  const data = {
    input: { hex, rgb: hexToRGB(hex), hsl: baseColor, name: getColorName(hex) },
    palettes,
    metadata: {
      colorTheory: '基于色彩理论生成的专业配色方案',
      totalPalettes: palettes.length,
      applications: ['Web 设计', 'UI/UX', '品牌设计', '室内设计', '服装搭配'],
    },
  }

  return respondJson(c, data, {
    text: (value) =>
      `配色方案: ${value.input.hex} (${value.input.name})\n\n${value.palettes
        .map((palette) => `${palette.name}: ${palette.colors.map((item) => item.hex).join(', ')}`)
        .join('\n')}`,
    markdown: (value) =>
      `# 配色方案\n\n## 基础颜色\n\n**${value.input.name}** - ${value.input.hex}\n\n${value.palettes
        .map(
          (palette) =>
            `### ${palette.name}\n\n${palette.description}\n\n${palette.colors
              .map((item) => `- **${item.name}** (${item.role}) - ${item.hex}`)
              .join('\n')}`,
        )
        .join('\n\n')}`,
  })
})
