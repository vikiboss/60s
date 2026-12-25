import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { fetchJson, USER_AGENT } from '../lib/fetch.ts'

export const LyricLineSchema = z.object({
  ms: z.number().int().openapi({ description: '歌词开始时间，毫秒' }),
  text: z.string().openapi({ description: '歌词文本' }),
})

export const LyricSchema = z.object({
  id: z.string().openapi({ description: 'QQ 音乐歌曲 MID' }),
  title: z.string(),
  artists: z.array(z.string()),
  album: z.string(),
  lyrics: z.array(LyricLineSchema),
})

const CHINESE_CREDIT_KEYWORDS = [
  '作词',
  '作曲',
  '词曲',
  '填词',
  '谱曲',
  '编曲',
  '原词曲',
  '原词',
  '原曲',
  '改编曲',
  '演唱',
  '原唱',
  '翻唱',
  '合唱',
  '伴唱',
  '主唱',
  '歌手',
  '艺人',
  '和声',
  '合音',
  '和音',
  '合声',
  '配唱',
  '人声',
  '童声',
  '声乐',
  '器乐',
  '伴奏',
  '吉他',
  '箱琴',
  '贝斯',
  '贝司',
  '键盘',
  '钢琴',
  '合成器',
  '鼓手',
  '架子鼓',
  '打击乐',
  '弦乐',
  '管弦乐',
  '管乐',
  '提琴',
  '小提琴',
  '中提琴',
  '大提琴',
  '低音提琴',
  '萨克斯',
  '长笛',
  '短笛',
  '哨笛',
  '竖笛',
  '笛子',
  '葫芦丝',
  '唢呐',
  '小号',
  '大号',
  '圆号',
  '长号',
  '口琴',
  '手风琴',
  '口哨',
  '二胡',
  '琵琶',
  '古筝',
  '古琴',
  '扬琴',
  '箜篌',
  '马林巴',
  '出品',
  '发行',
  '录音',
  '混音',
  '缩混',
  '母带',
  '制作',
  '监制',
  '总监制',
  '统筹',
  '企划',
  '策划',
  '宣传',
  '推广',
  '鸣谢',
  '致谢',
  '感谢',
  '版权',
  '著作权',
  '后期',
  '设计',
  '导演',
  '摄影',
  '剪辑',
  '造型',
  '妆发',
  '文案',
  '翻译',
  '校对',
  '演奏',
  '乐手',
  '团队',
  '声明',
  '音乐',
  '音效',
  '音频',
  '采样',
  '编程',
  '录制于',
  '录于',
  '制作于',
  '发行于',
]

const CHINESE_SINGLE_ROLES = new Set(['词', '曲', '鼓', '琴', '筝', '箫'])
const CHINESE_ACRONYM_ROLE = /\b(?:OP|SP|MV|A&R)\b/i

const ENGLISH_CREDIT_ROLE =
  /\b(?:lyrics?|lyricist|written|composed|composer|arranged?|arrangement|arranger|producer|produced|co-producer|executive producer|mixing|mixed|mix|remix(?:ed|er)?|mastering|mastered|recording|recorded|engineer(?:ed|ing)?|vocals?|bvox|backing vocals?|background vocals?|chorus|choir|guitars?|bass(?:es)?|drums?|keyboards?|pianos?|pads?|rhodes|mellotron|synthesizers?|synths?|programming|programmed|percussion|strings?|brass|horns?|saxophone|trumpet|trombone|flute|piccolo|clarinet|oboe|bassoon|whistle|harmonica|accordion|violin|viola|cello|double bass|studio|assistant|coordinator|organizer|production|publisher|label|release|distributor|thanks|acknowledg(?:e)?ment|director|design(?:er)?|photography|photographer|styling|stylist|makeup|hair|manager|management|instrumentation|instrument|editor|editing|supervisor|creative|booking|legal|publishing|admin|a&r|op|sp|mv)\b/i

const ENGLISH_EXACT_CREDIT_LABELS = /^(?:music|sound|art|video|album|artist)$/i
const ENGLISH_CREDIT_ABBREV = /^(?:AG|EG|BG|BV|PGM)\s*[：:]/i
const RECORDING_LOCATION_LINE = /^(?:recorded|mixed|mastered|engineered)\s+at\s+/i
const INSTRUMENTAL_NOTICE = /^(?:此歌曲|该歌曲|本歌曲)(?:为|是)?(?:纯音乐|没有填词|暂无歌词)/
const SEPARATOR_LINE = /^[-=*_~]{3,}$/
const STANDALONE_URL = /^(?:https?:\/\/|www\.)\S+$/i
const STANDALONE_EMAIL = /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i

function unwrapParentheses(text: string): string {
  const pairs: Array<[string, string]> = [
    ['(', ')'],
    ['（', '）'],
  ]
  for (const [open, close] of pairs) {
    if (text.startsWith(open) && text.endsWith(close)) return text.slice(1, -1).trim()
  }
  return text
}

function splitCreditLabel(text: string): string | undefined {
  const colonIndex = text.search(/[：:]/)
  if (colonIndex > 0) return text.slice(0, colonIndex).trim()

  const dashMatch = /^(.+?)\s+[-–—]\s+/.exec(text)
  return dashMatch?.[1]?.trim()
}

function isCopyrightLine(text: string): boolean {
  const candidate = unwrapParentheses(text)
  return (
    /^(?:©|℗|\(C\)|\(P\)|Copyright\b|All\s+Rights?\s+Reserved)/i.test(candidate) ||
    /^(?:版权声明|著作权声明|All\s+Rights?\s+Reserved)/i.test(candidate) ||
    /^(?:版权|著作权)(?:声明|所有|管理|方)?[：:\s]/i.test(candidate) ||
    /未经.*(?:许可|授权).*(?:不得|禁止|翻唱|翻录|使用|传播)/.test(candidate) ||
    /(?:不得|禁止).*(?:翻唱|翻录|复制|盗版|侵权|传播)/.test(candidate) ||
    /(?:著作权|版权).*(?:所有|声明|保留)/.test(candidate) ||
    /All\s+Rights?\s+Reserved/i.test(candidate)
  )
}

function isChineseCreditLine(text: string): boolean {
  const label = splitCreditLabel(text)
  if (!label || label.length > 24) return false
  if (!/^[\u4e00-\u9fa5A-Za-z0-9&/（）()·.\s-]+$/.test(label)) return false
  if (CHINESE_SINGLE_ROLES.has(label) || CHINESE_ACRONYM_ROLE.test(label)) return true
  return CHINESE_CREDIT_KEYWORDS.some((keyword) => label.includes(keyword))
}

function isEnglishCreditLine(text: string): boolean {
  const label = splitCreditLabel(text)
  if (!label || label.length > 60 || label.split(/\s+/).length > 8) return false
  if (!/[A-Za-z]/.test(label)) return false
  return ENGLISH_EXACT_CREDIT_LABELS.test(label) || ENGLISH_CREDIT_ROLE.test(label)
}

export function isInfoLine(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false
  if (SEPARATOR_LINE.test(trimmed)) return true
  if (isCopyrightLine(trimmed)) return true
  if (INSTRUMENTAL_NOTICE.test(trimmed)) return true
  if (STANDALONE_URL.test(trimmed) || STANDALONE_EMAIL.test(trimmed)) return true
  if (RECORDING_LOCATION_LINE.test(trimmed)) return true

  const candidate = unwrapParentheses(trimmed)
  if (isChineseCreditLine(candidate)) return true
  if (isEnglishCreditLine(candidate)) return true
  return ENGLISH_CREDIT_ABBREV.test(candidate)
}

export function parseLyric(raw: string, clean: boolean, title = '') {
  const timeRegex = /\[(\d{2}):(\d{2})(?:[.:](\d{2,3}))?\]/g
  const result: Array<z.infer<typeof LyricLineSchema>> = []

  for (const line of raw.split('\n')) {
    if (/^\[[a-z]+:/i.test(line)) continue

    const matches = [...line.matchAll(timeRegex)]
    if (!matches.length) continue

    const text = line.replace(timeRegex, '').trim()
    if (!text || (clean && isInfoLine(text))) continue

    for (const match of matches) {
      const minutes = Number.parseInt(match[1], 10)
      const seconds = Number.parseInt(match[2], 10)
      const milliseconds = match[3] ? Number.parseInt(match[3].padEnd(3, '0'), 10) : 0
      result.push({
        ms: minutes * 60 * 1000 + seconds * 1000 + milliseconds,
        text,
      })
    }
  }

  const lyrics = result.toSorted((a, b) => a.ms - b.ms)
  if (clean && title && lyrics[0]) {
    const [lineTitle, ...rest] = lyrics[0].text.split(/\s+[-–—]\s+/)
    const normalizeTitle = (value: string) =>
      value
        .replace(/[（(].*?[)）]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    if (rest.length && normalizeTitle(lineTitle) === normalizeTitle(title)) lyrics.shift()
  }
  return lyrics
}

async function searchSong(query: string): Promise<{ mid: string; name: string; singer: string } | null> {
  const options = { headers: { 'User-Agent': USER_AGENT, Referer: 'https://y.qq.com/' } }
  try {
    const smartbox = await fetchJson<any>(
      `https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=${encodeURIComponent(query)}`,
      options,
    )
    const item = smartbox?.data?.song?.itemlist?.[0]
    if (item?.mid) {
      return { mid: String(item.mid), name: String(item.name ?? ''), singer: String(item.singer ?? '') }
    }
  } catch {
    // 回退到 musicu 搜索
  }

  const search = await fetchJson<any>('https://u.y.qq.com/cgi-bin/musicu.fcg', {
    ...options,
    method: 'POST',
    headers: { 'Content-Type': 'application/json;charset=utf-8', ...options.headers },
    body: JSON.stringify({
      req: {
        method: 'DoSearchForQQMusicDesktop',
        module: 'music.search.SearchCgiService',
        param: { query, num_per_page: 1, page_num: 1, search_type: 0 },
      },
    }),
  })

  const song = search?.req?.data?.body?.song?.list?.[0]
  if (!song?.mid) return null

  return {
    mid: String(song.mid),
    name: String(song.name ?? ''),
    singer: ((song.singer ?? []) as any[])
      .map((item) => String(item.name ?? ''))
      .filter(Boolean)
      .join('/'),
  }
}

export async function getLyric(query: string, clean: boolean) {
  const song = await searchSong(query)
  if (!song) throw new HTTPException(404, { message: '未找到歌曲或歌词' })

  const lyricApi = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?format=json&nobase64=1&type=1&songmid=${song.mid}`
  const lyricData = await fetchJson<any>(lyricApi, {
    headers: { 'User-Agent': USER_AGENT, Referer: 'https://y.qq.com/' },
  })
  const rawLyric = String(lyricData?.lyric ?? '')

  if (!rawLyric) throw new HTTPException(404, { message: '未找到歌曲或歌词' })

  const meta = (tag: string) => rawLyric.match(new RegExp(`\\[${tag}:([^\\]]*)\\]`, 'i'))?.[1]?.trim() || ''
  const title = meta('ti') || song.name
  const artists = (meta('ar') || song.singer)
    .split(/[/、&]/)
    .map((item) => item.trim())
    .filter(Boolean)
  const album = meta('al')
  const lyrics = parseLyric(rawLyric, clean, title)

  return {
    id: song.mid,
    title,
    artists,
    album,
    lyrics,
  }
}
