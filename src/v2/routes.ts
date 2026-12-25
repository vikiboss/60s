import { Hono } from 'hono'

import { api } from './core/context.ts'
import type { ApiHandler } from './core/context.ts'
import type { AppEnv } from './core/env.ts'
import { optionsResponse } from './middlewares/not-found.ts'

import { service60s } from './modules/60s.module.ts'
import { service60sRss } from './modules/60s-rss.module.ts'
import { serviceAINews } from './modules/ai-news.module.ts'
import { serviceAnswer } from './modules/answer/answer.module.ts'
import { serviceAwesomeJs } from './modules/awesome-js/awesome-js.module.ts'
import { serviceBaike } from './modules/baike.module.ts'
import { serviceBili } from './modules/bili.module.ts'
import { serviceBing } from './modules/bing.module.ts'
import { serviceChangYa } from './modules/changya.module.ts'
import { serviceChemical } from './modules/chemical.module.ts'
import { serviceDouyin } from './modules/douyin.module.ts'
import { serviceDuanzi } from './modules/duanzi/duanzi.module.ts'
import { serviceEpic } from './modules/epic.module.ts'
import { serviceExRate } from './modules/exchange-rate.module.ts'
import { serviceFabing } from './modules/fabing/fabing.module.ts'
import { serviceFanyi } from './modules/fanyi/fanyi.module.ts'
import { serviceHash } from './modules/hash.module.ts'
import { serviceHitokoto } from './modules/hitokoto/hitokoto.module.ts'
import { serviceIP } from './modules/ip.module.ts'
import { serviceKfc } from './modules/kfc.module.ts'
import { serviceLuck } from './modules/luck/luck.module.ts'
import { serviceLunar } from './modules/lunar/lunar.module.ts'
import { serviceMaoyan } from './modules/maoyan/maoyan.module.ts'
import { serviceNcm } from './modules/ncm.module.ts'
import { serviceOG } from './modules/og.module.ts'
import { serviceQQ } from './modules/qq.module.ts'
import { serviceQRCode } from './modules/qrcode/qrcode.module.ts'
import { serviceTodayInHistory } from './modules/today-in-history.module.ts'
import { serviceToutiao } from './modules/toutiao.module.ts'
import { serviceWeather } from './modules/weather.module.ts'
import { serviceWeibo } from './modules/weibo.module.ts'
import { serviceZhihu } from './modules/zhihu.module.ts'
import { serviceDadJoke } from './modules/dad-joke/dad-joke.module.ts'
import { serviceHackerNews } from './modules/hacker-news.module.ts'
import { serviceRednote } from './modules/rednote.module.ts'
import { serviceBaidu } from './modules/baidu.module.ts'
import { serviceDongchedi } from './modules/dongchedi.module.ts'
import { serviceHealth } from './modules/health.module.ts'
import { servicePassword } from './modules/password/password.module.ts'
import { serviceColor } from './modules/color.module.ts'
import { serviceKuan } from './modules/kuan.module.ts'
import { serviceLyric } from './modules/lyric.module.ts'
import { serviceMoyu } from './modules/moyu.module.ts'
import { serviceFuelPrice } from './modules/fuel-price/fuel-price.module.ts'
import { GoldPriceService } from './modules/gold-price.module.ts'
import { serviceQuark } from './modules/quark.module.ts'
import { serviceWhois } from './modules/whois.module.ts'
import { olympicsService } from './modules/olympics/olympics.module.ts'
import { serviceDoubanWeekly } from './modules/douban-weekly.module.ts'
import { serviceITNews } from './modules/it-news.module.ts'

const serviceGoldPrice = new GoldPriceService()

type Method = 'get' | 'all'

export interface V2Route {
  method: Method
  path: string
  handler: ApiHandler
}

// === 以下为已发布的正式接口（顺序即 / 和 /endpoints 返回的顺序） ===
export const v2Routes: V2Route[] = [
  { method: 'get', path: '/60s', handler: service60s.handle() },
  { method: 'get', path: '/60s/rss', handler: service60sRss.handle() },
  { method: 'get', path: '/answer', handler: serviceAnswer.handle() },
  { method: 'get', path: '/baike', handler: serviceBaike.handle() },
  { method: 'get', path: '/bili', handler: serviceBili.handle() },
  { method: 'get', path: '/bing', handler: serviceBing.handle() },
  { method: 'get', path: '/changya', handler: serviceChangYa.handle() },
  { method: 'get', path: '/chemical', handler: serviceChemical.handle() },
  { method: 'get', path: '/douyin', handler: serviceDouyin.handle() },
  { method: 'get', path: '/duanzi', handler: serviceDuanzi.handle() },
  { method: 'get', path: '/epic', handler: serviceEpic.handle() },
  { method: 'get', path: '/exchange-rate', handler: serviceExRate.handle() },
  { method: 'get', path: '/fabing', handler: serviceFabing.handle() },
  { method: 'get', path: '/hitokoto', handler: serviceHitokoto.handle() },
  { method: 'get', path: '/ip', handler: serviceIP.handle() },
  { method: 'get', path: '/kfc', handler: serviceKfc.handle() },
  { method: 'get', path: '/luck', handler: serviceLuck.handle() },
  { method: 'get', path: '/today-in-history', handler: serviceTodayInHistory.handle() },
  { method: 'get', path: '/toutiao', handler: serviceToutiao.handle() },
  { method: 'get', path: '/weibo', handler: serviceWeibo.handle() },
  { method: 'get', path: '/zhihu', handler: serviceZhihu.handle() },
  { method: 'get', path: '/lunar', handler: serviceLunar.handle() },
  { method: 'get', path: '/ai-news', handler: serviceAINews.handle() },
  { method: 'get', path: '/it-news', handler: serviceITNews.handle() },
  { method: 'get', path: '/it-news/rank', handler: serviceITNews.handleRank() },
  { method: 'get', path: '/awesome-js', handler: serviceAwesomeJs.handle() },
  { method: 'get', path: '/qrcode', handler: serviceQRCode.handle() },
  { method: 'get', path: '/dad-joke', handler: serviceDadJoke.handle() },
  { method: 'get', path: '/rednote', handler: serviceRednote.handle() },
  { method: 'get', path: '/dongchedi', handler: serviceDongchedi.handle() },
  { method: 'get', path: '/moyu', handler: serviceMoyu.handle() },
  { method: 'get', path: '/quark', handler: serviceQuark.handle() },
  { method: 'get', path: '/whois', handler: serviceWhois.handle() },

  { method: 'get', path: '/health', handler: serviceHealth.handle() },
  { method: 'get', path: '/password', handler: servicePassword.handle() },
  { method: 'get', path: '/password/check', handler: servicePassword.handleCheck() },

  { method: 'get', path: '/maoyan/all/movie', handler: serviceMaoyan.handleAllMovie() },
  { method: 'get', path: '/maoyan/realtime/movie', handler: serviceMaoyan.handleRealtime('movie') },
  { method: 'get', path: '/maoyan/realtime/tv', handler: serviceMaoyan.handleRealtime('tv') },
  { method: 'get', path: '/maoyan/realtime/web', handler: serviceMaoyan.handleRealtime('web') },

  { method: 'get', path: '/hacker-news/new', handler: serviceHackerNews.handle('top') },
  { method: 'get', path: '/hacker-news/top', handler: serviceHackerNews.handle('top') },
  { method: 'get', path: '/hacker-news/best', handler: serviceHackerNews.handle('best') },

  { method: 'get', path: '/baidu/hot', handler: serviceBaidu.handleHotSearch() },
  { method: 'get', path: '/baidu/teleplay', handler: serviceBaidu.handleTeleplay() },
  { method: 'get', path: '/baidu/tieba', handler: serviceBaidu.handleTieba() },

  { method: 'get', path: '/weather/realtime', handler: serviceWeather.handle() },
  { method: 'get', path: '/weather/forecast', handler: serviceWeather.handleForecast() },

  { method: 'get', path: '/ncm-rank/list', handler: serviceNcm.handleRank() },
  { method: 'get', path: '/ncm-rank/:id', handler: serviceNcm.handleRankDetail() },

  { method: 'get', path: '/color/random', handler: serviceColor.handle() },
  { method: 'get', path: '/color/palette', handler: serviceColor.handlePalette() },

  { method: 'all', path: '/lyric', handler: serviceLyric.handle() },
  { method: 'all', path: '/fuel-price', handler: serviceFuelPrice.handle() },
  { method: 'get', path: '/gold-price', handler: serviceGoldPrice.handle() },
  { method: 'get', path: '/olympics', handler: olympicsService.handle() },
  { method: 'get', path: '/olympics/events', handler: olympicsService.handleEventList() },

  { method: 'get', path: '/douban/weekly/movie', handler: serviceDoubanWeekly.handle('movie') },
  { method: 'get', path: '/douban/weekly/tv_chinese', handler: serviceDoubanWeekly.handle('tv_chinese') },
  { method: 'get', path: '/douban/weekly/tv_global', handler: serviceDoubanWeekly.handle('tv_global') },
  { method: 'get', path: '/douban/weekly/show_chinese', handler: serviceDoubanWeekly.handle('show_chinese') },
  { method: 'get', path: '/douban/weekly/show_global', handler: serviceDoubanWeekly.handle('show_global') },

  // === 以下为支持 body 解析参数的接口 ===
  { method: 'all', path: '/og', handler: serviceOG.handle() },
  { method: 'all', path: '/hash', handler: serviceHash.handle() },

  { method: 'all', path: '/fanyi', handler: serviceFanyi.handle() },
  { method: 'all', path: '/fanyi/langs', handler: serviceFanyi.handleLangs() },

  // === 以下为测试接口，beta 前缀，接口可能不稳定 ===
  { method: 'get', path: '/beta/kuan', handler: serviceKuan.handle() },
  { method: 'get', path: '/beta/qq/profile', handler: serviceQQ.handle() },

  // === 以下接口为兼容保留，未来大版本移除 ===
  { method: 'get', path: '/exchange_rate', handler: serviceExRate.handle() },
  { method: 'get', path: '/today_in_history', handler: serviceTodayInHistory.handle() },
  { method: 'get', path: '/maoyan', handler: serviceMaoyan.handleAllMovie() },
  { method: 'get', path: '/baidu/realtime', handler: serviceBaidu.handleHotSearch() },
  { method: 'get', path: '/weather', handler: serviceWeather.handle() },
  { method: 'get', path: '/ncm-rank', handler: serviceNcm.handleRank() },
  { method: 'get', path: '/color', handler: serviceColor.handle() },
]

const GET_OPTIONS_ALLOW = 'HEAD, GET'
const ALL_OPTIONS_ALLOW = 'HEAD, DELETE, GET, PATCH, POST, PUT'
const ALL_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH']

export function createV2Router(): Hono<AppEnv> {
  const router = new Hono<AppEnv>()

  for (const { method, path, handler } of v2Routes) {
    if (method === 'all') {
      router.on(ALL_METHODS, path, api(handler))
      router.options(path, () => optionsResponse(ALL_OPTIONS_ALLOW))
    } else {
      router.get(path, api(handler))
      router.options(path, () => optionsResponse(GET_OPTIONS_ALLOW))
    }
  }

  return router
}
