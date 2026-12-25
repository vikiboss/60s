import crypto from 'node:crypto'
import zlib from 'node:zlib'

import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { fetchWithTimeout } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const ChangyaSchema = z.object({
  user: z.object({
    id: z.string(),
    nickname: z.string(),
    gender: z.string(),
    avatar: z.string(),
  }),
  song: z.object({
    title: z.string(),
    singer: z.string(),
    description: z.string(),
    lyrics: z.array(z.string()),
  }),
  audio: z.object({
    id: z.string(),
    mp3: z.string(),
    wav: z.string(),
    duration: z.number(),
    playCount: z.number().int(),
    likeCount: z.number(),
    commentCount: z.number().int(),
    pageUrl: z.string(),
    published: z.string(),
    publishedAt: z.number().int(),
  }),
})

const REC_AUTH_KEY = Buffer.from('4yA41WXmX3rxXv2o')
const REC_AUTH_IV = Buffer.from('o2vXxr3XmXW14Ay4')
const REC_AUTH_PREFIX = Buffer.from([0x75, 0x30])
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240805.005; mv ) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/91.0.4472.114 Mobile Safari/537.36'

const RECENT_LIMIT = 100
const recentIds: string[] = []
const recentIdSet = new Set<string>()

function encodeRecPayload(payload: unknown) {
  const gzipped = zlib.gzipSync(Buffer.from(JSON.stringify(payload)))
  const cipher = crypto.createCipheriv('aes-128-cbc', REC_AUTH_KEY, REC_AUTH_IV)
  const encrypted = Buffer.concat([cipher.update(gzipped), cipher.final()])
  return Buffer.concat([REC_AUTH_PREFIX, encrypted]).toString('base64')
}

function decodeRecPayload(encoded: string) {
  const decrypted = Buffer.from(encoded, 'base64').subarray(REC_AUTH_PREFIX.length)
  const decipher = crypto.createDecipheriv('aes-128-cbc', REC_AUTH_KEY, REC_AUTH_IV)
  const gzipped = Buffer.concat([decipher.update(decrypted), decipher.final()])
  return JSON.parse(zlib.gunzipSync(gzipped).toString('utf8'))
}

function safeDecodeURIComponent(value: string) {
  if (!value) return ''
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function rememberId(id: string) {
  recentIds.push(id)
  recentIdSet.add(id)
  if (recentIds.length > RECENT_LIMIT) {
    const removed = recentIds.shift()
    if (removed) recentIdSet.delete(removed)
  }
}

function pickRandomItem(items: any[]) {
  let candidates = items.filter((item) => !recentIdSet.has(String(item.audioId)))
  if (!candidates.length) {
    recentIds.length = 0
    recentIdSet.clear()
    candidates = items
  }

  const item = candidates[crypto.randomInt(candidates.length)]
  rememberId(String(item.audioId))
  return item
}

async function fetchRecItems() {
  const userId = crypto.randomInt(100000000, 1000000000)
  const body = {
    cursor: '-1',
    size: '8',
    recoId: crypto.randomUUID(),
    recEntry: 'HOME_PAGE',
    recTabType: 'origin',
    logExt: { brush_num: '1' },
  }

  const response = await fetchWithTimeout(
    `https://solo.api.singduck.cn/api/v1/solo/home/rec?user_id=${userId}`,
    {
      method: 'POST',
      headers: {
        'User-Agent': ANDROID_UA,
        'Content-Type': 'application/json',
        'X-Chang-Encoding': 'gzip',
      },
      body: encodeRecPayload(body),
    },
    8000,
  )

  if (!response.ok) {
    throw new HTTPException(502, { message: `获取唱鸭作品失败（${response.status}）` })
  }

  let result: any
  try {
    const envelope = (await response.json()) as any
    if (!envelope?.data) throw new Error('missing data')
    result = decodeRecPayload(String(envelope.data))
  } catch {
    throw new HTTPException(502, { message: '获取唱鸭作品失败' })
  }

  const items = (result?.homeRecResultVOS ?? [])
    .map((entry: any) => entry?.singalSegment)
    .filter((item: any) => item?.audioId && (item.originAudioUrl || item.audioUrl))

  if (!items.length) {
    throw new HTTPException(502, { message: '获取唱鸭作品失败' })
  }

  return items
}

export async function getChangya() {
  const item = pickRandomItem(await fetchRecItems())
  const mp3Url = safeDecodeURIComponent(item.audioUrl || item.segmentUrl || '')
  const wavUrl = safeDecodeURIComponent(item.originAudioUrl || '')
  const publishedAt = item.publishTime ? dayjs.tz(String(item.publishTime), TZ_SHANGHAI).valueOf() || 0 : 0
  const published = publishedAt ? dayjs(publishedAt).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : ''

  return {
    user: {
      id: String(item.userId ?? item.user?.userId ?? ''),
      nickname: String(item.nickname ?? item.user?.nickname ?? ''),
      gender: String(item.gender ?? item.user?.gender ?? ''),
      avatar: String(item.user?.avatarUrl ?? item.avatarUrl ?? ''),
    },
    song: {
      title: String(item.songName ?? ''),
      singer: String(item.artist ?? ''),
      description: String(item.audioDesc ?? ''),
      lyrics: String(item.lyric ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim()),
    },
    audio: {
      id: String(item.audioId ?? ''),
      mp3: mp3Url,
      wav: wavUrl,
      duration: Math.round((Number(item.audioDuration ?? 0) || 0) / 1000),
      playCount: Number(item.playCount ?? 0) || 0,
      likeCount: Number(item.likeCount ?? 0) || 0,
      commentCount: Number(item.commentCount ?? 0) || 0,
      pageUrl: `https://m.singduck.cn/user-piece/${item.audioId}`,
      published,
      publishedAt,
    },
  }
}
