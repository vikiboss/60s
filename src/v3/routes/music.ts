import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'
import { filesize } from 'filesize'

import { USER_AGENT } from '../lib/fetch.ts'
import type { V3Env } from '../env.ts'
import { withCache } from '../lib/cache.ts'
import { fetchJson, fetchText } from '../lib/fetch.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { CacheQuerySchema, MetaSchema } from '../schemas/common.ts'
import { ErrorSchema } from '../schemas/error.ts'

const successResponse = (dataSchema: z.ZodType, description: string) => ({
  description,
  content: {
    'application/json': {
      schema: z.object({ data: dataSchema, meta: MetaSchema }),
    },
    'text/plain': { schema: z.string() },
    'text/markdown': { schema: z.string() },
  },
})

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: ErrorSchema } },
})

const ChangyaSchema = z.object({
  user: z.object({
    nickname: z.string(),
    gender: z.string(),
    avatarUrl: z.string(),
  }),
  song: z.object({
    name: z.string(),
    singer: z.string(),
    lyrics: z.array(z.string()),
  }),
  audio: z.object({
    url: z.string(),
    duration: z.number(),
    likeCount: z.number(),
    link: z.string(),
    published: z.string(),
    publishedAt: z.number().int(),
  }),
})

const LyricLineSchema = z.object({
  ms: z.number().int(),
  time: z.string(),
  label: z.string(),
  lyric: z.string(),
})

const LyricSchema = z.object({
  title: z.string(),
  artists: z.array(z.string()),
  album: z.string(),
  offset: z.number().int(),
  lyrics: z.array(LyricLineSchema),
  formatted: z.string(),
  rawLyric: z.string(),
})

const NcmChartSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  cover: z.string(),
  updateFrequency: z.string(),
  updated: z.string(),
  updatedAt: z.number().int(),
  created: z.string(),
  createdAt: z.number().int(),
  url: z.string(),
})

const NcmQualitySchema = z
  .object({
    size: z.number().int(),
    sizeText: z.string(),
    bitrate: z.number().int(),
    extension: z.string(),
  })
  .nullable()

const NcmTrackSchema = z.object({
  id: z.number().int(),
  rank: z.number().int(),
  chartName: z.string(),
  title: z.string(),
  artists: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      cover: z.string(),
      url: z.string(),
    }),
  ),
  album: z.object({
    id: z.number().int(),
    name: z.string(),
    cover: z.string(),
    published: z.string(),
    publishedAt: z.number().int(),
    company: z.string(),
  }),
  duration: z.number().int(),
  durationText: z.string(),
  popularity: z.number(),
  score: z.number(),
  fee: z.number(),
  status: z.number(),
  quality: z.object({
    sq: NcmQualitySchema,
    hq: NcmQualitySchema,
    mq: NcmQualitySchema,
    lq: NcmQualitySchema,
  }),
  url: z.string(),
})

const changyaRoute = createRoute({
  method: 'get',
  path: '/music/changya',
  summary: '唱鸭随机作品',
  description: '随机获取一首唱鸭用户演唱作品。',
  responses: {
    200: successResponse(ChangyaSchema, '唱鸭随机作品'),
    502: errorResponse('上游服务请求失败'),
  },
})

const lyricRoute = createRoute({
  method: 'get',
  path: '/music/lyric',
  summary: '歌词搜索',
  description: '按歌曲名或关键词搜索 QQ 音乐歌词。',
  request: {
    query: z.object({
      query: z.string().trim().min(1).openapi({ description: '歌曲名或关键词' }),
      clean: z.stringbool().optional().default(true).openapi({ description: '过滤制作信息行，默认 true' }),
    }),
  },
  responses: {
    200: successResponse(LyricSchema, '歌词'),
    404: errorResponse('未找到歌曲或歌词'),
    502: errorResponse('上游服务请求失败'),
  },
})

const ncmChartsRoute = createRoute({
  method: 'get',
  path: '/music/ncm/charts',
  summary: '网易云音乐榜单',
  description: '获取网易云音乐榜单列表。',
  request: { query: CacheQuerySchema },
  responses: {
    200: successResponse(z.array(NcmChartSchema), '网易云音乐榜单列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

const ncmChartRoute = createRoute({
  method: 'get',
  path: '/music/ncm/charts/{id}',
  summary: '网易云音乐榜单详情',
  description: '获取指定网易云音乐榜单的歌曲列表。',
  request: {
    params: z.object({ id: z.string().regex(/^\d+$/, '榜单 ID 需为数字') }),
    query: CacheQuerySchema.extend({
      size: z.coerce.number().int().min(1).max(100).default(36).openapi({ description: '返回歌曲数量，默认 36' }),
    }),
  },
  responses: {
    200: successResponse(z.array(NcmTrackSchema), '榜单歌曲列表'),
    502: errorResponse('上游服务请求失败'),
  },
})

const CHANGYA_SEEDS = [
  '7o62vihNpccBDyDPv',
  '7onVzoWsr2m12T3Jn',
  '9o73vLjV8gBVXsaTK',
  'bop2h0lm9HqkTZk5l',
  'foh3CeIN82Vq2V1g8',
  'fop3CRU0CDDRVZyRv',
  'Io82fiEPMZXca3L2h',
  'jov3lixipX1myTZJ8',
  'Ko-3CFC4SwwgPVkad',
  'Koj3bFjg9iTHHFVwp',
  'OoC38kEclV2PHPw08',
  'QoM37qUJxRJg5ZR5U',
  'roz2SJYV8oy0sNHPl',
  'SoO36F74v12acJg5z',
  'SoQJ9cKu61FJ1Vwc7',
  'Soz3xRz1f230H3ws6',
  'toGZlBfZbukck2sHb',
  'WoENz0IiQVX1PLJs7',
]

async function fetchChangya() {
  const seed = CHANGYA_SEEDS[Math.floor(Math.random() * CHANGYA_SEEDS.length)]
  const html = await fetchText(`https://m.singduck.cn/user-piece/cont_${seed}`)
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''

  if (!raw) throw new HTTPException(502, { message: '获取唱鸭作品失败' })

  const pieces: any[] = JSON.parse(raw)?.props?.pageProps?.pieces ?? []
  if (!pieces.length) throw new HTTPException(502, { message: '获取唱鸭作品失败' })

  const item = pieces[Math.floor(Math.random() * pieces.length)]
  const audioUrl = item.originAudioUrl || item.audioUrl || item.recordUrl || ''
  const published = item.publishTime ? dayjs(item.publishTime).tz(TZ_SHANGHAI).format() : ''

  return {
    user: {
      nickname: String(item.nickname ?? ''),
      gender: String(item.gender ?? ''),
      avatarUrl: String(item.user?.avatarUrl ?? ''),
    },
    song: {
      name: String(item.songName ?? ''),
      singer: String(item.artist ?? ''),
      lyrics: String(item.lyric ?? '')
        .split('\n')
        .map((line) => line.trim()),
    },
    audio: {
      url: audioUrl ? decodeURIComponent(audioUrl) : '',
      duration: Number(item.audioDuration ?? 0) || 0,
      likeCount: Number(item.likeCount ?? 0) || 0,
      link: `https://m.singduck.cn/user-piece/cont_${item.ugcId}`,
      published,
      publishedAt: item.publishTime ? new Date(item.publishTime).getTime() : 0,
    },
  }
}

const LYRIC_CHINESE_KEYWORDS = new Set([
  '词',
  '曲',
  '编曲',
  '作词',
  '作曲',
  '演唱',
  '歌手',
  '艺人',
  '专辑',
  '制作人',
  '制作',
  '监制',
  '监棚',
  '混音',
  '混音师',
  '和声',
  '和音',
  '合声',
  '配唱',
  '和声配唱',
  '合声编写',
  '人声',
  '主唱',
  '合唱',
  '伴唱',
  '吉他',
  '低音吉他',
  '电吉他',
  '木吉他',
  '民谣吉他',
  '古典吉他',
  '键盘',
  '键盘乐器',
  '贝斯',
  '贝司',
  '鼓',
  '架子鼓',
  '打击乐',
  '弦乐',
  '管弦乐',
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
  '箫',
  '笛子',
  '埙',
  '葫芦丝',
  '唢呐',
  '小号',
  '大号',
  '圆号',
  '长号',
  '钢琴',
  '三角钢琴',
  '口琴',
  '手风琴',
  '口哨',
  '二胡',
  '琵琶',
  '古筝',
  '古琴',
  '扬琴',
  '琴',
  '筝',
  '箜篌',
  '马林巴',
  '出品',
  '发行',
  '录音',
  '录音师',
  '录音室',
  '录音棚',
  '录音工程师',
  '混音工程师',
  '混音录音室',
  '母带',
  '母带工程师',
  '母带后期',
  '母带后期处理工程师',
  '制作协力',
  '版权声明',
  '后期',
  '后期制作',
  '统筹',
  '项目统筹',
  '企划',
  '策划',
  '宣传',
  '推广',
  '特别鸣谢',
  '鸣谢',
  '感谢',
  '致谢',
  'OP',
  'SP',
])

const LYRIC_PATTERNS = {
  chineseLabel: /^[\u4e00-\u9fa5/]{1,10}[：:\s]/,
  colonSeparator: /[：:]/,
  englishLabel:
    /^(Written|Composed|Lyrics|Music|Arranged|Arrangement|Producer|Co-Producer|Executive Producer|Artist|Album|Lyricist|Composer|Vocal|Vocals|Bvox|Backing Vocals|Chorus|Choir|Guitar|E\.Guitar|A\.Guitar|Classical Guitar|Bass|Drums|Keyboards|Piano|Grand Piano|Whistle|Harmonica|Accordion|Strings|Violin|Viola|Cello|Double Bass|Brass|Saxophone|Trumpet|Trombone|Flute|Piccolo|Clarinet|Oboe|Bassoon|Engineer|Sound Engineer|Studio|Recording Studio|Assistant|Mastering|Recording|Mixing|Mix|Rhodes|Mellotron|Synthesizer|Synth|Production|Executive|Director|Sound|Background|Percussion|Programming|Coordinator|Organizer|Thanks|Special Thanks|Acknowledgment|OP|SP|Label|Publisher|Release|Distributor)(?:\s+by)?[：:\s/]/i,
  instrumentAbbrev:
    /^[A-Z][\w.]*\s*(Guitar|Guita|Bass|Drums|Piano|Keyboard|Vocal|Vocals|Bvox|Violin|Viola|Cello|Trumpet|Trombone|Sax|Saxophone|Flute|Synth|Synthesizer|Percussion|Strings|Harmonic|Choir)[：:\s]/i,
  copyright:
    /^(版权|著作权|Copyright|未经著作权人|任何人不得|不得|翻唱|翻录|盗版|侵权|授权|许可|All Rights|Rights Reserved|Reserved|\(C\)|\(P\)|©|℗)/i,
  byClause: /\s+by[：:\s]/i,
  formatTag:
    /^(op|ed|cv|ft|feat|featuring|feat\.|sp|vs|vs\.|remix|mix|ver|version|live|acoustic|instrumental|demo|original|cover)[：:\s.]/i,
  sourceInfo: /^(出自|来自|选自|收录于|特别鸣谢|鸣谢|感谢|致谢|from|source|thanks|special thanks)[：:\s]/i,
  timeLocationInfo: /^(录制于|录于|制作于|发行于|recorded|produced|released|at|in|on)[：:\s]/i,
  urlOrEmail: /(https?:\/\/|www\.|\.com|\.cn|\.net|\.org|@[\w.]+[\s(]|Studio\(|工作室\()/i,
  yearInfo: /^\d{4}年?[\s\u4e00-\u9fa5]*$/,
  parentheses: /^[(（].*[)）]$/,
  separatorLine: /^[-=*_~]{3,}$/,
}

function isInfoLine(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) return false

  if (LYRIC_PATTERNS.chineseLabel.test(trimmed) && LYRIC_PATTERNS.colonSeparator.test(trimmed)) {
    const beforeColon = trimmed.split(LYRIC_PATTERNS.colonSeparator)[0]
    for (const keyword of LYRIC_CHINESE_KEYWORDS) {
      if (beforeColon.includes(keyword)) return true
    }
  }

  return (
    LYRIC_PATTERNS.englishLabel.test(trimmed) ||
    LYRIC_PATTERNS.instrumentAbbrev.test(trimmed) ||
    LYRIC_PATTERNS.copyright.test(trimmed) ||
    LYRIC_PATTERNS.byClause.test(trimmed) ||
    LYRIC_PATTERNS.formatTag.test(trimmed) ||
    LYRIC_PATTERNS.sourceInfo.test(trimmed) ||
    LYRIC_PATTERNS.timeLocationInfo.test(trimmed) ||
    LYRIC_PATTERNS.urlOrEmail.test(trimmed) ||
    LYRIC_PATTERNS.yearInfo.test(trimmed) ||
    LYRIC_PATTERNS.parentheses.test(trimmed) ||
    LYRIC_PATTERNS.separatorLine.test(trimmed)
  )
}

function formatLyricTime(ms: number, withCentiseconds = false): string {
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  const centiseconds = Math.floor((ms % 1000) / 10)
  if (withCentiseconds) {
    return `[${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}.${centiseconds.toString().padStart(2, '0')}]`
  }
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
}

function parseLyric(raw: string, clean: boolean) {
  const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g
  const result: Array<{ ms: number; time: string; label: string; lyric: string }> = []

  for (const line of raw.split('\n')) {
    if (/^\[[a-z]+:/i.test(line)) continue

    const matches = [...line.matchAll(timeRegex)]
    if (!matches.length) continue

    const text = line.replace(timeRegex, '').trim()
    if (clean && text && isInfoLine(text)) continue

    for (const match of matches) {
      const minutes = Number.parseInt(match[1], 10)
      const seconds = Number.parseInt(match[2], 10)
      const milliseconds = match[3] ? Number.parseInt(match[3].padEnd(3, '0'), 10) : 0
      const ms = minutes * 60 * 1000 + seconds * 1000 + milliseconds
      result.push({
        ms,
        time: formatLyricTime(ms),
        label: formatLyricTime(ms, true),
        lyric: text,
      })
    }
  }

  const list = result.toSorted((a, b) => a.ms - b.ms)
  if (list[0]?.lyric?.includes(' - ')) list.shift()
  return list
}

function cleanLyric(raw: string, clean: boolean): string {
  return raw
    .split('\n')
    .reduce<string[]>((result, line) => {
      if (/^\[[a-z]+:/i.test(line)) return result
      const text = line.replace(/\[\d{2}:\d{2}(?:[.:]\d{2,3})?\]/g, '').trim()
      if (!text || (clean && isInfoLine(text))) return result
      result.push(text)
      return result
    }, [])
    .join('\n')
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

async function fetchLyric(query: string, clean: boolean) {
  const song = await searchSong(query)
  if (!song) throw new HTTPException(404, { message: '未找到歌曲或歌词' })

  const lyricApi = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?format=json&nobase64=1&type=1&songmid=${song.mid}`
  const lyricData = await fetchJson<any>(lyricApi, {
    headers: { 'User-Agent': USER_AGENT, Referer: 'https://y.qq.com/' },
  })
  const rawLyric = String(lyricData?.lyric ?? '')

  if (!rawLyric) throw new HTTPException(404, { message: '未找到歌曲或歌词' })

  const meta = (tag: string) => rawLyric.match(new RegExp(`\\[${tag}:([^\\]]*)\\]`, 'i'))?.[1]?.trim() || ''

  return {
    title: meta('ti') || song.name,
    artists: (meta('ar') || song.singer)
      .split(/[/、&]/)
      .map((item) => item.trim())
      .filter(Boolean),
    album: meta('al'),
    offset: Number.parseInt(rawLyric.match(/\[offset:(-?\d+)\]/)?.[1] || '0', 10),
    lyrics: parseLyric(rawLyric, clean),
    formatted: cleanLyric(rawLyric, clean),
    rawLyric,
  }
}

async function fetchNcmCharts() {
  const body = await fetchJson<any>('https://music.163.com/api/toplist', {
    headers: { Referer: 'https://music.163.com/' },
  })
  const list: any[] = body?.list ?? []

  return list.map((rank) => ({
    id: Number(rank.id ?? 0),
    name: String(rank.name ?? ''),
    description: rank.description ?? null,
    cover: String(rank.coverImgUrl ?? ''),
    updateFrequency: String(rank.updateFrequency ?? ''),
    updated: rank.updateTime ? dayjs(rank.updateTime).tz(TZ_SHANGHAI).format() : '',
    updatedAt: Number(rank.updateTime ?? 0),
    created: rank.createTime ? dayjs(rank.createTime).tz(TZ_SHANGHAI).format() : '',
    createdAt: Number(rank.createTime ?? 0),
    url: `https://music.163.com/#/discover/toplist?id=${rank.id}`,
  }))
}

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function mapQuality(music: any) {
  return music
    ? {
        size: Number(music.size ?? 0),
        sizeText: filesize(Number(music.size ?? 0)),
        bitrate: Number(music.bitrate ?? 0),
        extension: String(music.extension ?? ''),
      }
    : null
}

async function fetchNcmChart(id: string, size: number) {
  const body = await fetchJson<any>(`https://music.163.com/api/playlist/detail?id=${id}`, {
    headers: { Referer: 'https://music.163.com/' },
  })
  const result = body?.result

  if (!result) throw new HTTPException(502, { message: `获取榜单 ${id} 失败` })

  return ((result.tracks ?? []) as any[]).slice(0, size).map((track, index) => ({
    id: Number(track.id ?? 0),
    rank: index + 1,
    chartName: String(result.name ?? ''),
    title: String(track.name ?? ''),
    artists: ((track.artists ?? []) as any[]).map((artist) => ({
      id: Number(artist.id ?? 0),
      name: String(artist.name ?? ''),
      cover: String(artist.picUrl ?? ''),
      url: `https://music.163.com/#/artist?id=${artist.id}`,
    })),
    album: {
      id: Number(track.album?.id ?? 0),
      name: String(track.album?.name ?? '未知专辑'),
      cover: String(track.album?.picUrl || track.album?.blurPicUrl || ''),
      published: track.album?.publishTime
        ? dayjs(track.album.publishTime).tz(TZ_SHANGHAI).format('YYYY-MM-DD')
        : '未知日期',
      publishedAt: Number(track.album?.publishTime ?? 0),
      company: String(track.album?.company ?? ''),
    },
    duration: Number(track.duration ?? 0),
    durationText: formatDuration(Number(track.duration ?? 0)),
    popularity: Number(track.popularity ?? 0),
    score: Number(track.score ?? 0),
    fee: Number(track.fee ?? 0),
    status: Number(track.status ?? 0),
    quality: {
      sq: mapQuality(track.sqMusic),
      hq: mapQuality(track.hMusic),
      mq: mapQuality(track.mMusic),
      lq: mapQuality(track.lMusic),
    },
    url: `https://music.163.com/#/song?id=${track.id}`,
  }))
}

export const musicRouter = new OpenAPIHono<V3Env>()

musicRouter.openapi(changyaRoute, async (c) => {
  const data = await fetchChangya()

  return respondJson(c, data, {
    text: (value) => value.audio.url,
    markdown: (value) =>
      `# 唱鸭随机作品\n\n## ${value.song.name}\n\n**演唱**: ${value.user.nickname}\n\n**原唱**: ${value.song.singer}\n\n**时长**: ${Math.floor(value.audio.duration / 60)}:${(value.audio.duration % 60).toString().padStart(2, '0')}\n\n**发布时间**: ${value.audio.published}\n\n**点赞数**: ${value.audio.likeCount}\n\n[在线收听](${value.audio.link}) | [音频链接](${value.audio.url})\n\n---\n\n### 歌词\n\n${value.song.lyrics.slice(0, 6).join('\n')}`,
  })
})

musicRouter.openapi(lyricRoute, async (c) => {
  const { query, clean } = c.req.valid('query')
  const data = await fetchLyric(query, clean)

  return respondJson(c, data, {
    text: (value) => value.formatted,
    markdown: (value) =>
      `# ${value.title}\n\n**演唱**: ${value.artists.join(', ')}\n\n**专辑**: ${value.album}\n\n---\n\n${value.formatted}`,
  })
})

musicRouter.openapi(ncmChartsRoute, async (c) => {
  const { forceUpdate } = c.req.valid('query')
  const data = await withCache('music:ncm:charts', 30 * 60 * 1000, fetchNcmCharts, forceUpdate)

  return respondJson(c, data, {
    text: (value) =>
      `网易云音乐榜单\n\n${value.map((item, index) => `${index + 1}. ${item.name} (${item.updateFrequency})`).join('\n')}`,
    markdown: (value) =>
      `# 网易云音乐榜单\n\n${value
        .slice(0, 20)
        .map(
          (item, index) =>
            `### ${index + 1}. [${item.name}](${item.url})\n\n${item.description ? `${item.description}\n\n` : ''}${item.cover ? `![${item.name}](${item.cover})\n\n` : ''}**更新时间**: ${item.updated}`,
        )
        .join('\n\n')}`,
  })
})

musicRouter.openapi(ncmChartRoute, async (c) => {
  const { id } = c.req.valid('param')
  const { size, forceUpdate } = c.req.valid('query')
  const data = await withCache(
    `music:ncm:chart:${id}:${size}`,
    30 * 60 * 1000,
    () => fetchNcmChart(id, size),
    forceUpdate,
  )

  return respondJson(c, data, {
    text: (value) =>
      `网易云音乐${value[0]?.chartName ?? ''}\n\n${value
        .map(
          (item, index) =>
            `${index + 1}. ${item.title} - ${item.artists
              .slice(0, 2)
              .map((a) => a.name)
              .join('、')}`,
        )
        .join('\n')}`,
    markdown: (value) =>
      `# 网易云音乐${value[0]?.chartName ?? ''}\n\n${value
        .map(
          (item, index) =>
            `### ${index + 1}. [${item.title}](${item.url}) \`${item.durationText}\`\n\n**歌手**: ${item.artists.map((a) => `[${a.name}](${a.url})`).join(' / ')}\n\n**专辑**: ${item.album.name}\n\n**热度**: ${item.popularity} | **评分**: ${item.score}`,
        )
        .join('\n\n')}`,
  })
})
