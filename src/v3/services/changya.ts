import { z } from '@hono/zod-openapi'
import { HTTPException } from 'hono/http-exception'

import { fetchText } from '../lib/fetch.ts'
import { DATETIME_FORMAT, dayjs, TZ_SHANGHAI } from '../lib/time.ts'

export const ChangyaSchema = z.object({
  user: z.object({
    nickname: z.string(),
    gender: z.string(),
    avatar: z.string(),
  }),
  song: z.object({
    title: z.string(),
    singer: z.string(),
    lyrics: z.array(z.string()),
  }),
  audio: z.object({
    url: z.string(),
    duration: z.number(),
    likeCount: z.number(),
    pageUrl: z.string(),
    published: z.string(),
    publishedAt: z.number().int(),
  }),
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

export async function getChangya() {
  const seed = CHANGYA_SEEDS[Math.floor(Math.random() * CHANGYA_SEEDS.length)]
  const html = await fetchText(`https://m.singduck.cn/user-piece/cont_${seed}`)
  const raw = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''

  if (!raw) throw new HTTPException(502, { message: '获取唱鸭作品失败' })

  const pieces: any[] = JSON.parse(raw)?.props?.pageProps?.pieces ?? []
  if (!pieces.length) throw new HTTPException(502, { message: '获取唱鸭作品失败' })

  const item = pieces[Math.floor(Math.random() * pieces.length)]
  const audioUrl = item.originAudioUrl || item.audioUrl || item.recordUrl || ''
  const publishedAt = item.publishTime ? dayjs(item.publishTime).valueOf() || 0 : 0
  const published = publishedAt ? dayjs(publishedAt).tz(TZ_SHANGHAI).format(DATETIME_FORMAT) : ''

  return {
    user: {
      nickname: String(item.nickname ?? ''),
      gender: String(item.gender ?? ''),
      avatar: String(item.user?.avatarUrl ?? ''),
    },
    song: {
      title: String(item.songName ?? ''),
      singer: String(item.artist ?? ''),
      lyrics: String(item.lyric ?? '')
        .split('\n')
        .map((line) => line.trim()),
    },
    audio: {
      url: audioUrl ? decodeURIComponent(audioUrl) : '',
      duration: Math.round((Number(item.audioDuration ?? 0) || 0) / 1000),
      likeCount: Number(item.likeCount ?? 0) || 0,
      pageUrl: `https://m.singduck.cn/user-piece/cont_${item.ugcId}`,
      published,
      publishedAt,
    },
  }
}
