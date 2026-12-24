import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { type DailyNews, getDailyNews } from './60s.ts'

const RSS_DAYS = 7

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function buildSixtySecondsRss(items: DailyNews[], selfUrl: string): string {
  const now = dayjs().tz(TZ_SHANGHAI)
  const buildDate = now.format('ddd, DD MMM YYYY HH:mm:ss ZZ')

  const itemsXml = items
    .map((item) => {
      const link = `https://60s-static.viki.moe?date=${item.date}`
      const pubDate = dayjs(item.date).tz(TZ_SHANGHAI).format('ddd, DD MMM YYYY 00:00:00 ZZ')
      const newsHtml = item.news
        .map((entry, index) => {
          const newsItem = typeof entry === 'string' ? { title: entry, link: '' } : entry
          const text = `${index + 1}. ${escapeXml(newsItem.title)}`
          if (newsItem.link) {
            return `<p>${text}<br/><a href="${escapeXml(newsItem.link)}" target="_blank">🔗 ${escapeXml(newsItem.link)}</a></p>`
          }
          return `<p>${text}</p>`
        })
        .join('\n')
      const tipHtml = item.tip ? `<h3>💬 微语</h3><p>${escapeXml(item.tip)}</p>` : ''
      const imageHtml = item.image
        ? `<h3>📷 图片版本</h3><img src="${escapeXml(item.image)}" alt="每天 60s 读懂世界" style="max-width: 100%; height: auto;"/>`
        : ''
      const footerHtml = `<hr/><p>图片版本可以复制并分享给你的好朋友。访问 <a href="${link}" target="_blank">项目页面</a> 获取更多信息。本 RSS 订阅由开源项目 <a href="https://github.com/vikiboss/60s" target="_blank">vikiboss/60s</a> 提供数据支持。</p>`
      const description = `<![CDATA[
<p>早上好，今天是 ${escapeXml(dayjs(item.date).tz(TZ_SHANGHAI).format('YYYY 年 M 月 D 日'))}，${escapeXml(item.dayOfWeek)}，农历${escapeXml(item.lunarDate)}。</p>
${newsHtml}
${tipHtml}
${imageHtml}
${footerHtml}
]]>`

      return `    <item>
      <title>📅 ${item.date} ${escapeXml(item.dayOfWeek)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
    </item>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>每天 60s 读懂世界</title>
    <link>https://60s-static.viki.moe</link>
    <description>每天 60 秒，一图一文，读懂世界大事！</description>
    <language>zh-CN</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>
    <image>
      <url>https://image.viki.moe/share/60s.png</url>
      <title>每天 60s 读懂世界</title>
      <link>https://60s-static.viki.moe</link>
    </image>
${itemsXml}
  </channel>
</rss>`
}

export async function getSixtySecondsRss(forceUpdate: boolean, selfUrl: string) {
  const now = dayjs().tz(TZ_SHANGHAI)
  const dates = Array.from({ length: RSS_DAYS }, (_, index) => now.subtract(index, 'day').format('YYYY-MM-DD'))
  const items = (await Promise.all(dates.map((date) => getDailyNews(date, forceUpdate).catch(() => null)))).filter(
    (item): item is DailyNews => item !== null,
  )

  return buildSixtySecondsRss(items, selfUrl)
}
