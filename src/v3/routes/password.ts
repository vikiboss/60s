import crypto from 'node:crypto'
import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import commonPasswordsData from '../data/passwords.json' with { type: 'json' }
import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz'
const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const NUMBERS = '0123456789'
const SYMBOLS = '!@#$%^&*()_+-=[]{}|;:,.<>?'
const SIMILAR_CHARS = 'il1Lo0O'
const AMBIGUOUS_CHARS = '{}[]()/\\\'"`~,;.<>'

function removeChars(source: string, toRemove: string) {
  return source
    .split('')
    .filter((char) => !toRemove.includes(char))
    .join('')
}

function getRandomChar(charset: string) {
  return charset[crypto.randomInt(charset.length)]
}

function shuffleString(str: string) {
  const chars = str.split('')
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function calculateEntropy(password: string, charsetSize: number) {
  if (charsetSize === 0) return 0
  return Math.round(password.length * Math.log2(charsetSize) * 100) / 100
}

function getPasswordStrength(entropy: number) {
  if (entropy < 30) return { level: '极弱', description: '密码强度极低，极易被破解' }
  if (entropy < 40) return { level: '弱', description: '密码强度较低，容易被破解' }
  if (entropy < 50) return { level: '中等', description: '密码强度中等，有一定安全性' }
  if (entropy < 60) return { level: '强', description: '密码强度较高，具有良好安全性' }
  return { level: '极强', description: '密码强度极高，具有优秀安全性' }
}

function getTimeToCrack(entropy: number) {
  const combinations = Math.pow(2, entropy)
  const attemptsPerSecond = 1000000000
  const secondsToCrack = combinations / (2 * attemptsPerSecond)

  if (secondsToCrack < 1) return { time: '< 1秒' }
  if (secondsToCrack < 60) return { time: `${Math.round(secondsToCrack)}秒` }
  if (secondsToCrack < 3600) return { time: `${Math.round(secondsToCrack / 60)}分钟` }
  if (secondsToCrack < 86400) return { time: `${Math.round(secondsToCrack / 3600)}小时` }
  if (secondsToCrack < 31536000) return { time: `${Math.round(secondsToCrack / 86400)}天` }
  if (secondsToCrack < 31536000000) return { time: `${Math.round(secondsToCrack / 31536000)}年` }
  return { time: '数百万年' }
}

function hasRepeatedChars(password: string) {
  for (let i = 0; i < password.length - 2; i++) {
    if (password[i] === password[i + 1] && password[i] === password[i + 2]) return true
  }
  return false
}

function hasSequentialChars(password: string) {
  const sequences = [
    'abcdefghijklmnopqrstuvwxyz',
    'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
    '0123456789',
    'qwertyuiop',
    'asdfghjkl',
    'zxcvbnm',
  ]
  for (const seq of sequences) {
    for (let i = 0; i <= seq.length - 3; i++) {
      const subSeq = seq.substring(i, i + 3)
      if (password.includes(subSeq) || password.includes(subSeq.split('').reverse().join(''))) return true
    }
  }
  return false
}

function isCommonPassword(password: string) {
  const lower = password.toLowerCase()
  return (
    commonPasswordsData.keyboard_patterns.some((pattern) => lower.includes(pattern) || pattern.includes(lower)) ||
    commonPasswordsData.common_passwords.includes(lower) ||
    commonPasswordsData.chinese_common_passwords.includes(lower) ||
    commonPasswordsData.common_names.includes(lower) ||
    commonPasswordsData.common_words.includes(lower)
  )
}

function calculatePasswordScore(
  length: number,
  hasLowercase: boolean,
  hasUppercase: boolean,
  hasNumbers: boolean,
  hasSymbols: boolean,
) {
  let score = length * 4
  if (hasLowercase) score += 2
  if (hasUppercase) score += 2
  if (hasNumbers) score += 4
  if (hasSymbols) score += 6
  const varietyCount = [hasLowercase, hasUppercase, hasNumbers, hasSymbols].filter(Boolean).length
  score += varietyCount * 2
  if (length >= 8) score += 5
  if (length >= 12) score += 5
  if (length >= 16) score += 5
  return score
}

function getStrengthFromScore(score: number) {
  if (score < 30) return { level: '极弱', description: '密码过于简单，需要立即改进' }
  if (score < 50) return { level: '弱', description: '密码强度不足，建议增强' }
  if (score < 70) return { level: '中等', description: '密码强度一般，可以进一步改进' }
  if (score < 85) return { level: '强', description: '密码强度良好' }
  return { level: '极强', description: '密码强度优秀' }
}

const SECURITY_TIPS = [
  '使用密码管理器生成和存储复杂密码',
  '为不同账户使用不同的密码',
  '定期更换重要账户的密码',
  '启用双因素认证（2FA）增强安全性',
  '避免在公共场合输入密码',
  '不要将密码保存在浏览器中（除非使用可信的密码管理器）',
  '避免使用个人信息作为密码',
  '长密码比复杂密码更安全',
]

const PasswordSchema = z.object({
  password: z.string(),
  length: z.number().int(),
  config: z.object({
    includeNumbers: z.boolean(),
    includeSymbols: z.boolean(),
    includeLowercase: z.boolean(),
    includeUppercase: z.boolean(),
    excludeSimilar: z.boolean(),
    excludeAmbiguous: z.boolean(),
  }),
  characterSets: z.object({
    lowercase: z.string(),
    uppercase: z.string(),
    numbers: z.string(),
    symbols: z.string(),
    usedSets: z.array(z.string()),
  }),
  generationInfo: z.object({
    entropy: z.number(),
    strength: z.string(),
    timeToCrack: z.string(),
  }),
})

const PasswordStrengthSchema = z.object({
  password: z.string(),
  length: z.number().int(),
  score: z.number().int(),
  strength: z.string(),
  entropy: z.number(),
  timeToCrack: z.string(),
  characterAnalysis: z.object({
    hasLowercase: z.boolean(),
    hasUppercase: z.boolean(),
    hasNumbers: z.boolean(),
    hasSymbols: z.boolean(),
    hasRepeated: z.boolean(),
    hasSequential: z.boolean(),
    characterVariety: z.number().int(),
  }),
  recommendations: z.array(z.string()),
  securityTips: z.array(z.string()),
})

const passwordRoute = createRoute({
  method: 'get',
  path: '/tool/password',
  summary: '随机密码生成',
  description: '根据配置生成随机密码并评估强度。',
  request: {
    query: CacheQuerySchema.extend({
      length: z.coerce
        .number()
        .int()
        .min(4)
        .max(128)
        .optional()
        .default(16)
        .openapi({ description: '密码长度（4-128），默认 16' }),
      numbers: z.stringbool().optional().default(true).openapi({ description: '包含数字，默认 true' }),
      symbols: z.stringbool().optional().default(false).openapi({ description: '包含符号，默认 false' }),
      lowercase: z.stringbool().optional().default(true).openapi({ description: '包含小写字母，默认 true' }),
      uppercase: z.stringbool().optional().default(true).openapi({ description: '包含大写字母，默认 true' }),
      excludeSimilar: z.stringbool().optional().default(true).openapi({ description: '排除相似字符，默认 true' }),
      excludeAmbiguous: z.stringbool().optional().default(true).openapi({ description: '排除模糊字符，默认 true' }),
    }),
  },
  responses: {
    200: {
      description: '生成的密码',
      content: {
        'application/json': { schema: z.object({ data: PasswordSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: { description: '参数错误', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

const checkRoute = createRoute({
  method: 'get',
  path: '/tool/password/check',
  summary: '密码强度检测',
  description: '分析密码强度并给出安全建议。',
  request: {
    query: z.object({
      password: z.string().min(1).max(128).openapi({ description: '待检测的密码（最多 128 个字符）' }),
    }),
  },
  responses: {
    200: {
      description: '密码强度检测结果',
      content: {
        'application/json': { schema: z.object({ data: PasswordStrengthSchema, meta: MetaSchema }) },
        'text/plain': { schema: z.string() },
        'text/markdown': { schema: z.string() },
      },
    },
    400: { description: '参数错误', content: { 'application/json': { schema: ErrorSchema } } },
  },
})

export const passwordRouter = new OpenAPIHono<V3Env>()

passwordRouter.openapi(passwordRoute, async (c) => {
  const params = c.req.valid('query')
  if (!params.numbers && !params.symbols && !params.lowercase && !params.uppercase) {
    throw new HTTPException(400, { message: '至少需要包含一种字符类型（数字、符号、小写字母、大写字母）' })
  }

  let lowercase = LOWERCASE
  let uppercase = UPPERCASE
  let numbers = NUMBERS
  let symbols = SYMBOLS

  if (params.excludeSimilar) {
    lowercase = removeChars(lowercase, SIMILAR_CHARS)
    uppercase = removeChars(uppercase, SIMILAR_CHARS)
    numbers = removeChars(numbers, SIMILAR_CHARS)
    symbols = removeChars(symbols, SIMILAR_CHARS)
  }
  if (params.excludeAmbiguous) symbols = removeChars(symbols, AMBIGUOUS_CHARS)

  let charset = ''
  const usedSets: string[] = []
  if (params.lowercase) {
    charset += lowercase
    usedSets.push('lowercase')
  }
  if (params.uppercase) {
    charset += uppercase
    usedSets.push('uppercase')
  }
  if (params.numbers) {
    charset += numbers
    usedSets.push('numbers')
  }
  if (params.symbols) {
    charset += symbols
    usedSets.push('symbols')
  }

  let password = ''
  if (usedSets.length > 1 && params.length >= usedSets.length) {
    if (params.lowercase) password += getRandomChar(lowercase)
    if (params.uppercase) password += getRandomChar(uppercase)
    if (params.numbers) password += getRandomChar(numbers)
    if (params.symbols) password += getRandomChar(symbols)
    while (password.length < params.length) password += getRandomChar(charset)
    password = shuffleString(password)
  } else {
    while (password.length < params.length) password += getRandomChar(charset)
  }

  const entropy = calculateEntropy(password, charset.length)
  const strength = getPasswordStrength(entropy)
  const timeToCrack = getTimeToCrack(entropy)
  const data = {
    password,
    length: password.length,
    config: {
      includeNumbers: params.numbers,
      includeSymbols: params.symbols,
      includeLowercase: params.lowercase,
      includeUppercase: params.uppercase,
      excludeSimilar: params.excludeSimilar,
      excludeAmbiguous: params.excludeAmbiguous,
    },
    characterSets: {
      lowercase: params.lowercase ? lowercase : '',
      uppercase: params.uppercase ? uppercase : '',
      numbers: params.numbers ? numbers : '',
      symbols: params.symbols ? symbols : '',
      usedSets,
    },
    generationInfo: { entropy, strength: strength.level, timeToCrack: timeToCrack.time },
  }

  return respondJson(c, data, {
    text: (value) => value.password,
    markdown: (value) => {
      const setLabels: Record<string, string> = {
        lowercase: '小写字母',
        uppercase: '大写字母',
        numbers: '数字',
        symbols: '特殊符号',
      }
      return `# 随机密码生成\n\n## 生成的密码\n\n\`\`\`\n${value.password}\n\`\`\`\n\n## 密码信息\n\n- **长度**: ${value.length} 位\n- **字符类型**: ${value.characterSets.usedSets.map((set) => setLabels[set] || set).join('、')}\n- **熵值**: ${value.generationInfo.entropy} bits\n- **强度**: ${value.generationInfo.strength}\n\n## 破解时间\n\n${value.generationInfo.timeToCrack}`
    },
  })
})

passwordRouter.openapi(checkRoute, async (c) => {
  const { password } = c.req.valid('query')
  const length = password.length
  const hasLowercase = /[a-z]/.test(password)
  const hasUppercase = /[A-Z]/.test(password)
  const hasNumbers = /\d/.test(password)
  const hasSymbols = /[^a-zA-Z0-9]/.test(password)
  const hasRepeated = hasRepeatedChars(password)
  const hasSequential = hasSequentialChars(password)

  let characterVariety = 0
  if (hasLowercase) characterVariety += 26
  if (hasUppercase) characterVariety += 26
  if (hasNumbers) characterVariety += 10
  if (hasSymbols) characterVariety += 32

  const entropy = calculateEntropy(password, characterVariety)
  let score = calculatePasswordScore(length, hasLowercase, hasUppercase, hasNumbers, hasSymbols)
  if (hasRepeated) score -= 10
  if (hasSequential) score -= 15
  const common = isCommonPassword(password)
  if (common) score -= 20
  score = Math.max(0, Math.min(100, score))

  const strength = getStrengthFromScore(score)
  const timeToCrack = getTimeToCrack(entropy)
  const recommendations: string[] = []
  if (length < 8) recommendations.push('建议密码长度至少 8 位')
  else if (length < 12) recommendations.push('建议密码长度至少 12 位以获得更好安全性')
  if (!hasLowercase) recommendations.push('建议包含小写字母')
  if (!hasUppercase) recommendations.push('建议包含大写字母')
  if (!hasNumbers) recommendations.push('建议包含数字')
  if (!hasSymbols) recommendations.push('建议包含特殊符号')
  if (hasRepeated) recommendations.push('避免连续重复字符')
  if (hasSequential) recommendations.push('避免使用连续序列字符')
  if (common) recommendations.push('避免使用常见密码')
  if (score >= 85) recommendations.push('密码强度已经很好！')

  const data = {
    password,
    length,
    score,
    strength: strength.level,
    entropy,
    timeToCrack: timeToCrack.time,
    characterAnalysis: {
      hasLowercase,
      hasUppercase,
      hasNumbers,
      hasSymbols,
      hasRepeated,
      hasSequential,
      characterVariety,
    },
    recommendations,
    securityTips: SECURITY_TIPS,
  }

  return respondJson(c, data, {
    text: (value) =>
      [
        `评分: ${value.score}/100`,
        `强度: ${value.strength}`,
        `熵值: ${value.entropy} bits`,
        `破解时间: ${value.timeToCrack}`,
        value.recommendations.length ? `建议: ${value.recommendations.join('；')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    markdown: (value) =>
      `# 密码强度检测\n\n**评分**: ${value.score}/100 | **强度**: ${value.strength}\n\n**熵值**: ${value.entropy} bits\n\n**破解时间**: ${value.timeToCrack}\n\n## 字符分析\n\n| 类型 | 状态 |\n|------|------|\n| 小写字母 | ${value.characterAnalysis.hasLowercase ? '有' : '无'} |\n| 大写字母 | ${value.characterAnalysis.hasUppercase ? '有' : '无'} |\n| 数字 | ${value.characterAnalysis.hasNumbers ? '有' : '无'} |\n| 特殊符号 | ${value.characterAnalysis.hasSymbols ? '有' : '无'} |\n| 重复字符 | ${value.characterAnalysis.hasRepeated ? '有' : '无'} |\n| 连续字符 | ${value.characterAnalysis.hasSequential ? '有' : '无'} |\n\n**字符种类数**: ${value.characterAnalysis.characterVariety}\n\n## 改进建议\n\n${value.recommendations.length ? value.recommendations.map((item) => `- ${item}`).join('\n') : '- 密码强度已经很好！'}\n\n## 安全提示\n\n${value.securityTips
        .slice(0, 5)
        .map((tip) => `- ${tip}`)
        .join('\n')}`,
  })
})
