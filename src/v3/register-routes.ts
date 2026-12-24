import { register60sRoute } from './routes/60s.ts'
import { register60sRssRoute } from './routes/60s-rss.ts'
import { registerAiNewsRoute } from './routes/ai-news.ts'
import { registerAnswerRoute } from './routes/answer.ts'
import { registerAwesomeJsRoute } from './routes/awesome-js.ts'
import { registerBaiduRoute } from './routes/baidu.ts'
import { registerBaiduTeleplayRoute } from './routes/baidu-teleplay.ts'
import { registerBaikeRoute } from './routes/baike.ts'
import { registerBilibiliRoute } from './routes/bilibili.ts'
import { registerBingDailyRoute } from './routes/bing-daily.ts'
import { registerChangyaRoute } from './routes/changya.ts'
import { registerDadJokeRoute } from './routes/dad-joke.ts'
import { registerDongchediRoute } from './routes/dongchedi.ts'
import { registerDoubanWeeklyRoute } from './routes/douban-weekly.ts'
import { registerDouyinRoute } from './routes/douyin.ts'
import { registerDuanziRoute } from './routes/duanzi.ts'
import { registerEpicRoute } from './routes/epic.ts'
import { registerExchangeRateRoute } from './routes/exchange-rate.ts'
import { registerFabingRoute } from './routes/fabing.ts'
import { registerFanyiLangsRoute } from './routes/fanyi-langs.ts'
import { registerFanyiRoute } from './routes/fanyi.ts'
import { registerFuelPriceRoute } from './routes/fuel-price.ts'
import { registerGoldPriceRoute } from './routes/gold-price.ts'
import { registerHackerNewsRoute } from './routes/hacker-news.ts'
import { registerHitokotoRoute } from './routes/hitokoto.ts'
import { registerIpRoute } from './routes/ip.ts'
import { registerItNewsRoute } from './routes/it-news.ts'
import { registerItRankRoute } from './routes/it-rank.ts'
import { registerKfcRoute } from './routes/kfc.ts'
import { registerKuanRoute } from './routes/kuan.ts'
import { registerLuckRoute } from './routes/luck.ts'
import { registerLyricRoute } from './routes/lyric.ts'
import { registerOgRoute } from './routes/og.ts'
import { registerOlympicsEventsRoute } from './routes/olympics-events.ts'
import { registerOlympicsMedalsRoute } from './routes/olympics-medals.ts'
import { registerQqProfileRoute } from './routes/qq-profile.ts'
import { registerQrcodeRoute } from './routes/qrcode.ts'
import { registerQuarkRoute } from './routes/quark.ts'
import { registerRednoteRoute } from './routes/rednote.ts'
import { registerTiebaRoute } from './routes/tieba.ts'
import { registerTodayInHistoryRoute } from './routes/today-in-history.ts'
import { registerToutiaoRoute } from './routes/toutiao.ts'
import { registerWeatherForecastRoute } from './routes/weather-forecast.ts'
import { registerWeatherRoute } from './routes/weather.ts'
import { registerWeiboRoute } from './routes/weibo.ts'
import { registerWhoisRoute } from './routes/whois.ts'
import { registerZhihuRoute } from './routes/zhihu.ts'

import type { V3Env } from './env.ts'
import type { OpenAPIHono } from '@hono/zod-openapi'

const routeRegistrars = [
  register60sRoute,
  register60sRssRoute,
  registerAiNewsRoute,
  registerAnswerRoute,
  registerAwesomeJsRoute,
  registerBaiduRoute,
  registerBaiduTeleplayRoute,
  registerBaikeRoute,
  registerBilibiliRoute,
  registerBingDailyRoute,
  registerChangyaRoute,
  registerDadJokeRoute,
  registerDongchediRoute,
  registerDoubanWeeklyRoute,
  registerDouyinRoute,
  registerDuanziRoute,
  registerEpicRoute,
  registerExchangeRateRoute,
  registerFabingRoute,
  registerFanyiLangsRoute,
  registerFanyiRoute,
  registerFuelPriceRoute,
  registerGoldPriceRoute,
  registerHackerNewsRoute,
  registerHitokotoRoute,
  registerIpRoute,
  registerItNewsRoute,
  registerItRankRoute,
  registerKfcRoute,
  registerKuanRoute,
  registerLuckRoute,
  registerLyricRoute,
  registerOgRoute,
  registerOlympicsEventsRoute,
  registerOlympicsMedalsRoute,
  registerQqProfileRoute,
  registerQrcodeRoute,
  registerQuarkRoute,
  registerRednoteRoute,
  registerTiebaRoute,
  registerTodayInHistoryRoute,
  registerToutiaoRoute,
  registerWeatherForecastRoute,
  registerWeatherRoute,
  registerWeiboRoute,
  registerWhoisRoute,
  registerZhihuRoute,
]

export function registerRoutes(app: OpenAPIHono<V3Env>) {
  for (const register of routeRegistrars) register(app)
}
