import { createRoute, OpenAPIHono, z } from '@hono/zod-openapi'
import chineseDays from 'chinese-days'
import { HTTPException } from 'hono/http-exception'
import { SolarTime, LegalHoliday, Zodiac, Week, Phase, Constellation } from 'tyme4ts'

import type { V3Env } from '../env.ts'
import { respondJson } from '../lib/respond.ts'
import { dayjs, TZ_SHANGHAI } from '../lib/time.ts'
import { MetaSchema } from '../schemas/common.ts'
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

const lunarRoute = createRoute({
  method: 'get',
  path: '/lunar/date',
  summary: '农历日期',
  description: '查询公历日期对应的农历、干支、节气、宜忌、运势等信息。',
  request: {
    query: z.object({
      date: z.string().trim().optional().openapi({ description: '日期字符串或 10/13 位时间戳，默认当前时间' }),
    }),
  },
  responses: {
    200: successResponse(z.record(z.string(), z.any()), '农历信息'),
    400: errorResponse('日期格式无效'),
  },
})

const TimeProgressSchema = z.object({
  passed: z.number().int(),
  total: z.number().int(),
  remaining: z.number().int(),
  percentage: z.number(),
})

const MoyuCalendarSchema = z.object({
  date: z.object({
    gregorian: z.string(),
    weekday: z.string(),
    dayOfWeek: z.number().int(),
    lunar: z.object({
      year: z.number().int(),
      month: z.number().int(),
      day: z.number().int(),
      yearCN: z.string(),
      monthCN: z.string(),
      dayCN: z.string(),
      isLeapMonth: z.boolean(),
      yearGanZhi: z.string(),
      monthGanZhi: z.string(),
      dayGanZhi: z.string(),
      zodiac: z.string(),
    }),
  }),
  today: z.object({
    isWeekend: z.boolean(),
    isHoliday: z.boolean(),
    isWorkday: z.boolean(),
    holidayName: z.string().nullable(),
    solarTerm: z.string().nullable(),
    lunarFestivals: z.array(z.string()),
  }),
  progress: z.object({
    week: TimeProgressSchema,
    month: TimeProgressSchema,
    year: TimeProgressSchema,
  }),
  currentHoliday: z
    .object({
      name: z.string(),
      dayOfHoliday: z.number().int(),
      daysRemaining: z.number().int(),
      totalDays: z.number().int(),
    })
    .nullable(),
  nextHoliday: z
    .object({
      name: z.string(),
      date: z.string(),
      until: z.number().int(),
      duration: z.number().int(),
      workdays: z.array(z.string()),
    })
    .nullable(),
  nextWeekend: z
    .object({
      date: z.string(),
      weekday: z.string(),
      daysUntil: z.number().int(),
    })
    .nullable(),
  countdown: z.object({
    toWeekEnd: z.number().int(),
    toFriday: z.number().int(),
    toMonthEnd: z.number().int(),
    toYearEnd: z.number().int(),
  }),
  moyuQuote: z.string(),
})

const moyuRoute = createRoute({
  method: 'get',
  path: '/moyu/calendar',
  summary: '摸鱼日历',
  description: '获取打工人摸鱼日历，包含节假日、农历、节气、进度与倒计时。',
  request: {
    query: z.object({
      date: z.string().trim().optional().openapi({ description: '日期 YYYY-MM-DD，默认今天' }),
    }),
  },
  responses: {
    200: successResponse(MoyuCalendarSchema, '摸鱼日历'),
    400: errorResponse('日期格式无效'),
  },
})

const NAYIN_MAP: Record<string, string> = {
  甲子: '海中金',
  乙丑: '海中金',
  丙寅: '炉中火',
  丁卯: '炉中火',
  戊辰: '大林木',
  己巳: '大林木',
  庚午: '路旁土',
  辛未: '路旁土',
  壬申: '剑锋金',
  癸酉: '剑锋金',
  甲戌: '山头火',
  乙亥: '山头火',
  丙子: '涧下水',
  丁丑: '涧下水',
  戊寅: '城头土',
  己卯: '城头土',
  庚辰: '白蜡金',
  辛巳: '白蜡金',
  壬午: '杨柳木',
  癸未: '杨柳木',
  甲申: '泉中水',
  乙酉: '泉中水',
  丙戌: '屋上土',
  丁亥: '屋上土',
  戊子: '霹雳火',
  己丑: '霹雳火',
  庚寅: '松柏木',
  辛卯: '松柏木',
  壬辰: '长流水',
  癸巳: '长流水',
  甲午: '砂石金',
  乙未: '砂石金',
  丙申: '山下火',
  丁酉: '山下火',
  戊戌: '平地木',
  己亥: '平地木',
  庚子: '壁上土',
  辛丑: '壁上土',
  壬寅: '金箔金',
  癸卯: '金箔金',
  甲辰: '覆灯火',
  乙巳: '覆灯火',
  丙午: '天河水',
  丁未: '天河水',
  戊申: '大驿土',
  己酉: '大驿土',
  庚戌: '钗环金',
  辛亥: '钗环金',
  壬子: '桑柘木',
  癸丑: '桑柘木',
  甲寅: '大溪水',
  乙卯: '大溪水',
  丙辰: '沙中土',
  丁巳: '沙中土',
  戊午: '天上火',
  己未: '天上火',
  庚申: '石榴木',
  辛酉: '石榴木',
  壬戌: '大海水',
  癸亥: '大海水',
}

function getNayin(ganzhi: string): string {
  return NAYIN_MAP[ganzhi] || '未知'
}

function getBaiziDescription(ganzhi: string): string {
  const map: Record<string, string> = {
    甲子: '海中金命，做事有始有终，个性沉稳。',
    乙丑: '海中金命，为人忠厚老实，心地善良。',
    丙寅: '炉中火命，性格急躁但有才华。',
    丁卯: '炉中火命，聪明伶俐，善于交际。',
    戊辰: '大林木命，心胸宽广，有领导能力。',
    己巳: '大林木命，智慧过人，善于理财。',
  }
  return map[ganzhi] || '性格温和，为人正直诚信。'
}

function getDailyFortune(ganzhi: string): string {
  const list = [
    '今日运势平稳，适合处理日常事务',
    '今日贵人运佳，有望得到他人帮助',
    '今日财运亨通，投资理财可获利',
    '今日感情运势不错，单身者有桃花',
    '今日工作顺利，上司赏识',
    '今日健康运佳，精神饱满',
    '今日学习运好，适合进修',
  ]
  return list[(ganzhi.charCodeAt(0) + ganzhi.charCodeAt(1)) % list.length]
}

function getCareerFortune(ganzhi: string): string {
  const list = [
    '事业稳步上升，把握机会',
    '工作中有贵人相助',
    '适合团队合作，发挥所长',
    '创新思维得到认可',
    '领导能力突出，升职有望',
  ]
  return list[(ganzhi.charCodeAt(0) * 2 + ganzhi.charCodeAt(1)) % list.length]
}

function getMoneyFortune(ganzhi: string): string {
  const list = [
    '财运平稳，收支平衡',
    '正财运佳，工资奖金丰厚',
    '偏财运不错，可小试投资',
    '理财有道，积累渐丰',
    '支出较多，节俭为宜',
  ]
  return list[(ganzhi.charCodeAt(0) + ganzhi.charCodeAt(1) * 3) % list.length]
}

function getLoveFortune(ganzhi: string): string {
  const list = [
    '感情稳定，恋人关系和谐',
    '桃花运旺，单身者有缘分',
    '夫妻恩爱，家庭和睦',
    '感情需要沟通，避免误会',
    '情感丰富，表达爱意的好时机',
  ]
  return list[(ganzhi.charCodeAt(0) * 5 + ganzhi.charCodeAt(1)) % list.length]
}

function getSolarTermsConstants() {
  return [
    { name: '立春', desc: '春季开始' },
    { name: '雨水', desc: '降雨增多' },
    { name: '惊蛰', desc: '春雷乍响' },
    { name: '春分', desc: '昼夜等长' },
    { name: '清明', desc: '天清地明' },
    { name: '谷雨', desc: '雨生百谷' },
    { name: '立夏', desc: '夏季开始' },
    { name: '小满', desc: '麦粒渐满' },
    { name: '芒种', desc: '麦类收割' },
    { name: '夏至', desc: '白昼最长' },
    { name: '小暑', desc: '天气渐热' },
    { name: '大暑', desc: '一年最热' },
    { name: '立秋', desc: '秋季开始' },
    { name: '处暑', desc: '暑热结束' },
    { name: '白露', desc: '露水增多' },
    { name: '秋分', desc: '昼夜等长' },
    { name: '寒露', desc: '露水渐凉' },
    { name: '霜降', desc: '开始降霜' },
    { name: '立冬', desc: '冬季开始' },
    { name: '小雪', desc: '开始降雪' },
    { name: '大雪', desc: '降雪增多' },
    { name: '冬至', desc: '白昼最短' },
    { name: '小寒', desc: '天气渐冷' },
    { name: '大寒', desc: '一年最冷' },
  ]
}

function getConstellation() {
  const startDates = [321, 420, 521, 622, 723, 823, 923, 1024, 1123, 1222, 120, 219]
  const endDates = [419, 520, 621, 722, 822, 922, 1023, 1122, 1221, 119, 218, 320]

  return Constellation.NAMES.map((name, index) => {
    const startDate = startDates[index]
    const endDate = endDates[index]
    const startMonth = Math.floor(startDate / 100)
    const startDay = startDate % 100
    const endMonth = Math.floor(endDate / 100)
    const endDay = endDate % 100
    const start = `${startMonth}月${startDay}日`
    const end = `${endMonth}月${endDay}日`
    return {
      name,
      desc: `${name}座`,
      start,
      end,
      range: `${start}~${end}`,
      startMonth,
      startDay,
      endMonth,
      endDay,
    }
  })
}

function getHoliday(year: number) {
  const list = (LegalHoliday.DATA.match(/.{1,13}/g) || [])
    .filter((entry) => entry.startsWith(year.toString()))
    .map((entry: string) => ({
      date: entry.slice(0, 8),
      name: LegalHoliday.NAMES[Number(entry[9])] || '-',
      isWork: LegalHoliday.NAMES[Number(entry[8])] === '0',
      isAfter: entry[10] === '+',
      isBefore: entry[10] === '-',
      offset: +entry.slice(11, 13),
    }))
    .filter((entry) => !entry.isWork)

  return Object.entries(Object.groupBy(list, (entry) => entry.name)).map(([name, items = []]) => {
    const targetDay = items.find((entry) => entry.offset === 0)
    const format = (value?: string) => value?.replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
    return {
      name,
      date: format(targetDay?.date) || null,
      start: format(items[0]?.date),
      end: format(items[items.length - 1]?.date),
    }
  })
}

function parseDateQuery(date: string | undefined) {
  if (!date) return dayjs().tz(TZ_SHANGHAI)
  if (/^\d{10}$/.test(date)) return dayjs(Number(date) * 1000).tz(TZ_SHANGHAI)
  if (/^\d{13}$/.test(date)) return dayjs(Number(date)).tz(TZ_SHANGHAI)
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? dayjs.tz(date, TZ_SHANGHAI) : dayjs(date).tz(TZ_SHANGHAI)
  if (!parsed.isValid()) throw new HTTPException(400, { message: '日期格式无效' })
  return parsed
}

function buildLunar(date: string | undefined) {
  const now = parseDateQuery(date)
  const solarTime = SolarTime.fromYmdHms(
    now.year(),
    now.month() + 1,
    now.date(),
    now.hour(),
    now.minute(),
    now.second(),
  )
  const solarDay = solarTime.getSolarDay()
  const solarMonth = solarDay.getSolarMonth()
  const solarYear = solarMonth.getSolarYear()
  const solarWeek = solarDay.getSolarWeek(0)
  const lunarHour = solarTime.getLunarHour()
  const lunarDay = lunarHour.getLunarDay()
  const lunarMonth = lunarDay.getLunarMonth()
  const lunarYear = lunarMonth.getLunarYear()
  const holiday = solarDay.getLegalHoliday()
  const dayPercent = (now.valueOf() - now.startOf('day').valueOf()) / (24 * 60 * 60 * 1000)
  const yearPercent = solarDay.getIndexInYear() / (solarYear.isLeap() ? 366 : 365)
  const monthPercent = now.date() / solarMonth.getDayCount()
  const weekPercent = now.day() / 7
  const seasonIndex = solarMonth.getSeason().getIndex()

  return {
    solar: {
      year: now.year(),
      month: now.month() + 1,
      day: now.date(),
      hour: now.hour(),
      minute: now.minute(),
      second: now.second(),
      full: now.format('YYYY-MM-DD'),
      fullWithTime: now.format('YYYY-MM-DD HH:mm:ss'),
      week: now.day(),
      weekDesc: `星期${Week.fromIndex(now.day()).getName()}`,
      weekDescShort: Week.fromIndex(now.day()).getName(),
      season: seasonIndex + 1,
      seasonDesc: solarMonth.getSeason().getName(),
      seasonDescShort: solarMonth.getSeason().getName().replace('季度', ''),
      seasonName: ['春', '夏', '秋', '冬'][seasonIndex],
      seasonNameDesc: ['春天', '夏天', '秋天', '冬天'][seasonIndex],
      isLeapYear: solarYear.isLeap(),
    },
    lunar: {
      year: lunarYear.getName().replace('农历', '').replace('年', ''),
      month: lunarMonth.getName().replace('闰', '').replace('月', ''),
      day: lunarDay.getName(),
      hour: lunarHour.getName().replace('时', ''),
      fullWithHour: `${lunarDay.toString()}${lunarHour.getName()}`,
      descShort: lunarDay.toString(),
      yearDesc: lunarYear.getName(),
      monthDesc: lunarMonth.getName(),
      dayDesc: lunarDay.getName(),
      hourDesc: lunarHour.getName(),
      isLeapMonth: lunarMonth.isLeap(),
    },
    stats: {
      dayOfYear: solarDay.getIndexInYear() + 1,
      weekOfYear: solarWeek.getIndexInYear() + 1,
      weekOfMonth: solarWeek.getIndex() + 1,
      percents: {
        year: yearPercent,
        month: monthPercent,
        week: weekPercent,
        day: dayPercent,
      },
      percentsFormatted: {
        year: `${(yearPercent * 100).toFixed(2)}%`,
        month: `${(monthPercent * 100).toFixed(2)}%`,
        week: `${(weekPercent * 100).toFixed(2)}%`,
        day: `${(dayPercent * 100).toFixed(2)}%`,
      },
    },
    term: {
      today: solarDay.getTermDay().getDayIndex() === 0 ? solarDay.getTermDay().getName() : null,
      stage: {
        name: solarDay.getTerm().getName(),
        position: solarDay.getTermDay().getDayIndex() + 1,
        isJie: solarDay.getTerm().isJie(),
        isQi: solarDay.getTerm().isQi(),
      },
    },
    zodiac: {
      year: lunarYear.getSixtyCycle().getEarthBranch().getZodiac().getName(),
      month: lunarMonth.getSixtyCycle().getEarthBranch().getZodiac().getName(),
      day: lunarDay.getSixtyCycle().getEarthBranch().getZodiac().getName(),
      hour: lunarHour.getSixtyCycle().getEarthBranch().getZodiac().getName(),
    },
    sixtyCycle: {
      year: {
        heavenStem: lunarYear.getSixtyCycle().getHeavenStem().getName(),
        earthBranch: lunarYear.getSixtyCycle().getEarthBranch().getName(),
        name: `${lunarYear.getSixtyCycle().getName()}年`,
        nameShort: lunarYear.getSixtyCycle().getName(),
      },
      month: {
        heavenStem: lunarMonth.getSixtyCycle().getHeavenStem().getName(),
        earthBranch: lunarMonth.getSixtyCycle().getEarthBranch().getName(),
        name: `${lunarMonth.getSixtyCycle().getName()}月`,
        nameShort: lunarMonth.getSixtyCycle().getName(),
      },
      day: {
        heavenStem: lunarDay.getSixtyCycle().getHeavenStem().getName(),
        earthBranch: lunarDay.getSixtyCycle().getEarthBranch().getName(),
        name: `${lunarDay.getSixtyCycle().getName()}日`,
        nameShort: lunarDay.getSixtyCycle().getName(),
      },
      hour: {
        heavenStem: lunarHour.getSixtyCycle().getHeavenStem().getName(),
        earthBranch: lunarHour.getSixtyCycle().getEarthBranch().getName(),
        name: `${lunarHour.getSixtyCycle().getName()}时`,
        nameShort: lunarHour.getSixtyCycle().getName(),
      },
    },
    legalHoliday: holiday ? { name: holiday.getName(), isWork: holiday.isWork() } : null,
    festival: {
      solar: solarDay.getFestival()?.getName() ?? null,
      lunar: lunarDay.getFestival()?.getName() ?? null,
      bothDesc:
        [solarDay.getFestival()?.getName(), lunarDay.getFestival()?.getName()].filter(Boolean).join('、') || null,
    },
    phase: {
      name: lunarDay.getPhase().getName(),
      position: lunarDay.getPhase().getIndex() + 1,
    },
    constellation: {
      name: `${solarDay.getConstellation().getName()}座`,
      nameShort: solarDay.getConstellation().getName(),
    },
    taboo: {
      day: {
        recommends: lunarDay
          .getRecommends()
          .map((item) => item.getName())
          .join('.'),
        avoids: lunarDay
          .getAvoids()
          .map((item) => item.getName())
          .join('.'),
      },
      hour: {
        hour: lunarHour.getName(),
        hourShort: lunarHour.getName().replace('时', ''),
        avoids: lunarHour
          .getAvoids()
          .map((item) => item.getName())
          .join('.'),
        recommends: lunarHour
          .getRecommends()
          .map((item) => item.getName())
          .join('.'),
      },
      hours: Array.from({ length: 12 }, (_, index) => {
        const hour = lunarHour.next(index)
        return {
          hour: hour.getName(),
          hourShort: hour.getName().replace('时', ''),
          recommends: hour
            .getRecommends()
            .map((item) => item.getName())
            .join('.'),
          avoids: hour
            .getAvoids()
            .map((item) => item.getName())
            .join('.'),
        }
      }),
    },
    julianDay: solarDay.getJulianDay().getDay(),
    nayin: {
      year: getNayin(lunarYear.getSixtyCycle().getName()),
      month: getNayin(lunarMonth.getSixtyCycle().getName()),
      day: getNayin(lunarDay.getSixtyCycle().getName()),
      hour: getNayin(lunarHour.getSixtyCycle().getName()),
    },
    baizi: {
      yearBaizi: getBaiziDescription(lunarYear.getSixtyCycle().getName()),
      dayBaizi: getBaiziDescription(lunarDay.getSixtyCycle().getName()),
    },
    fortune: {
      todayLuck: getDailyFortune(lunarDay.getSixtyCycle().getName()),
      career: getCareerFortune(lunarDay.getSixtyCycle().getName()),
      money: getMoneyFortune(lunarDay.getSixtyCycle().getName()),
      love: getLoveFortune(lunarDay.getSixtyCycle().getName()),
    },
    constants: {
      legalHolidayList: getHoliday(now.year()),
      phaseList: Phase.NAMES.map((name, index) => ({ name, lunarDay: index + 1 })),
      zodiacList: Zodiac.NAMES,
      constellationList: getConstellation(),
      heavenStems: ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'],
      earthBranches: ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'],
      solarTerms: getSolarTermsConstants(),
    },
  }
}

const { isHoliday, isWorkday, getDayDetail, getLunarDate, getSolarTerms, getLunarFestivals } = chineseDays

function extractChineseName(name: string | null): string | null {
  if (!name) return null
  const parts = name.split(',')
  return parts.length >= 2 ? parts[1].trim() : name
}

const MOYU_QUOTES = [
  '工作再累，一天也是24小时；摸鱼再爽，一天也是24小时。既然都是24小时，为什么不选择爽呢？',
  '老板赚的是我们加班的钱，我摸的是老板的鱼。谁占便宜还不一定呢。',
  '认真工作只会让你的老板买上更好的车，而摸鱼会让你的心情更加愉悦。',
  '打工人，打工魂，打工都是人上人。摸鱼人，摸鱼魂，摸鱼才是人上人！',
  '你在认真工作的时候，有人在摸鱼。你在加班的时候，有人在钓鱼。人生苦短，及时摸鱼。',
  '世界上有两种人：一种是在认真工作，一种是在摸鱼。前者为老板打工，后者为自己打工。',
  '别人上班赚工资，我上班只为摸鱼。我们不一样，不一样～',
  '有的人为了工作而活着，有的人为了摸鱼而工作。我显然属于后者。',
  '摸鱼使我快乐，加班令我痛苦。人生在世，当然要追求快乐啊！',
  '钱是老板的，命是自己的。工作做不完还有明天，命没了就真的没了。',
  '今日摸鱼，明日也摸。日日摸鱼，心情大好！',
  '认真上班的人不一定会升职加薪，但会认真摸鱼的人一定会快乐无边。',
  '工作做得再好，老板也只会说：这是你应该做的。但摸鱼带来的快乐，是实实在在的！',
  '我的座右铭：能坐着绝不站着，能躺着绝不坐着，能摸鱼绝不工作。',
  '老板喊你认真干活的时候，请记住：他是在为他自己梦想买单，而不是你的。',
]

function buildProgress(today: ReturnType<typeof dayjs>) {
  const startOfWeek = today.day() === 0 ? today.subtract(6, 'day') : today.subtract(today.day() - 1, 'day')
  const weekPassed = today.diff(startOfWeek, 'day') + 1
  const weekTotal = 7
  const endOfMonth = today.endOf('month')
  const monthPassed = today.date()
  const monthTotal = endOfMonth.date()
  const startOfYear = today.startOf('year')
  const endOfYear = today.endOf('year')
  const yearPassed = today.diff(startOfYear, 'day') + 1
  const yearTotal = endOfYear.diff(startOfYear, 'day') + 1

  return {
    week: {
      passed: weekPassed,
      total: weekTotal,
      remaining: weekTotal - weekPassed,
      percentage: Math.round((weekPassed / weekTotal) * 100),
    },
    month: {
      passed: monthPassed,
      total: monthTotal,
      remaining: monthTotal - monthPassed,
      percentage: Math.round((monthPassed / monthTotal) * 100),
    },
    year: {
      passed: yearPassed,
      total: yearTotal,
      remaining: yearTotal - yearPassed,
      percentage: Math.round((yearPassed / yearTotal) * 100),
    },
  }
}

function findCurrentHoliday(today: ReturnType<typeof dayjs>) {
  const dateStr = today.format('YYYY-MM-DD')
  if (!isHoliday(dateStr)) return null

  const detail = getDayDetail(dateStr)
  let startDate = today
  while (startDate.subtract(1, 'day').format('YYYY-MM-DD') >= '2000-01-01') {
    const prevDateStr = startDate.subtract(1, 'day').format('YYYY-MM-DD')
    if (!isHoliday(prevDateStr)) break
    startDate = startDate.subtract(1, 'day')
  }

  let duration = 0
  let checkDate = startDate
  while (isHoliday(checkDate.format('YYYY-MM-DD'))) {
    duration++
    checkDate = checkDate.add(1, 'day')
  }

  const dayOfHoliday = today.diff(startDate, 'day') + 1
  return {
    name: extractChineseName(detail.name) || detail.name,
    dayOfHoliday,
    daysRemaining: duration - dayOfHoliday + 1,
    totalDays: duration,
  }
}

function findNextHoliday(today: ReturnType<typeof dayjs>) {
  const searchEnd = today.add(365, 'day')
  let currentCheck = today.add(1, 'day')

  while (currentCheck.isBefore(searchEnd)) {
    const dateStr = currentCheck.format('YYYY-MM-DD')
    const dayOfWeek = currentCheck.day()
    if (isHoliday(dateStr) && dayOfWeek !== 0 && dayOfWeek !== 6) {
      const detail = getDayDetail(dateStr)
      let duration = 0
      let checkDate = currentCheck
      while (isHoliday(checkDate.format('YYYY-MM-DD'))) {
        duration++
        checkDate = checkDate.add(1, 'day')
      }
      return {
        name: extractChineseName(detail.name) || detail.name,
        date: dateStr,
        until: currentCheck.diff(today, 'day'),
        duration,
        workdays: [],
      }
    }
    currentCheck = currentCheck.add(1, 'day')
  }

  return null
}

function findNextWeekend(today: ReturnType<typeof dayjs>) {
  let currentCheck = today.add(1, 'day')
  const dayOfWeek = currentCheck.day()
  if (dayOfWeek !== 0 && dayOfWeek !== 6) currentCheck = currentCheck.add(6 - dayOfWeek, 'day')
  return {
    date: currentCheck.format('YYYY-MM-DD'),
    weekday: currentCheck.day() === 6 ? '星期六' : '星期日',
    daysUntil: currentCheck.diff(today, 'day'),
  }
}

function calculateCountdown(today: ReturnType<typeof dayjs>) {
  const dayOfWeek = today.day()
  const toWeekEnd = dayOfWeek === 0 ? 6 : dayOfWeek === 6 ? 0 : 6 - dayOfWeek
  const toFriday = dayOfWeek === 5 ? 0 : dayOfWeek === 6 ? 6 : dayOfWeek === 0 ? 5 : 5 - dayOfWeek
  return {
    toWeekEnd,
    toFriday,
    toMonthEnd: today.endOf('month').diff(today, 'day'),
    toYearEnd: today.endOf('year').diff(today, 'day'),
  }
}

function buildMoyuCalendar(dateStr?: string) {
  if (dateStr) {
    if (!dayjs.tz(dateStr, TZ_SHANGHAI).isValid()) throw new HTTPException(400, { message: '日期格式无效' })
  }
  const today = (dateStr ? dayjs.tz(dateStr, TZ_SHANGHAI) : dayjs().tz(TZ_SHANGHAI)).startOf('day')
  const gregorianDate = today.format('YYYY-MM-DD')
  const lunarInfo = getLunarDate(gregorianDate)
  const dayOfWeek = today.day()
  const weekdays = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
  const isHolidayToday = isHoliday(gregorianDate)
  const isWorkdayToday = isWorkday(gregorianDate)
  const dayDetail = getDayDetail(gregorianDate)
  const solarTermsToday = getSolarTerms(gregorianDate, gregorianDate)
  const lunarFestivalsToday = getLunarFestivals(gregorianDate, gregorianDate)
  const dateNum = Number.parseInt(today.format('YYYYMMDD'), 10)

  return {
    date: {
      gregorian: gregorianDate,
      weekday: weekdays[dayOfWeek],
      dayOfWeek,
      lunar: {
        year: lunarInfo.lunarYear,
        month: lunarInfo.lunarMon,
        day: lunarInfo.lunarDay,
        yearCN: lunarInfo.lunarYearCN,
        monthCN: lunarInfo.lunarMonCN,
        dayCN: lunarInfo.lunarDayCN,
        isLeapMonth: lunarInfo.isLeap,
        yearGanZhi: lunarInfo.yearCyl,
        monthGanZhi: lunarInfo.monCyl,
        dayGanZhi: lunarInfo.dayCyl,
        zodiac: lunarInfo.zodiac,
      },
    },
    today: {
      isWeekend,
      isHoliday: isHolidayToday,
      isWorkday: isWorkdayToday,
      holidayName: isHolidayToday ? extractChineseName(dayDetail.name) : null,
      solarTerm: solarTermsToday.length > 0 ? solarTermsToday[0].name : null,
      lunarFestivals: lunarFestivalsToday.length > 0 ? lunarFestivalsToday[0].name : [],
    },
    progress: buildProgress(today),
    currentHoliday: findCurrentHoliday(today),
    nextHoliday: findNextHoliday(today),
    nextWeekend: findNextWeekend(today),
    countdown: calculateCountdown(today),
    moyuQuote: MOYU_QUOTES[dateNum % MOYU_QUOTES.length],
  }
}

export const calendarRouter = new OpenAPIHono<V3Env>()

calendarRouter.openapi(lunarRoute, async (c) => {
  const { date } = c.req.valid('query')
  const data = buildLunar(date)

  return respondJson(c, data, {
    text: (value) =>
      `${value.solar.full} ${value.solar.weekDesc} ${value.lunar.descShort}\n${value.term.stage.name}第${value.term.stage.position}天\n${value.constellation.name} ${value.zodiac.year}年\n宜: ${value.taboo.day.recommends || '无'}\n忌: ${value.taboo.day.avoids || '无'}`,
    markdown: (value) =>
      `# ${value.solar.full} ${value.solar.weekDesc}\n\n## 农历信息\n\n**${value.lunar.descShort}** (${value.lunar.isLeapMonth ? '闰月' : '平月'})\n\n**干支**: ${value.sixtyCycle.year.name} ${value.sixtyCycle.month.name} ${value.sixtyCycle.day.name}\n\n**生肖**: ${value.zodiac.year}年 ${value.zodiac.month}月 ${value.zodiac.day}日\n\n**纳音**: ${value.nayin.year}\n\n## 节气与星座\n\n**节气**: ${value.term.stage.name}第${value.term.stage.position}天${value.term.today ? ` (今日${value.term.today})` : ''}\n\n**星座**: ${value.constellation.name}\n\n**月相**: ${value.phase.name}\n\n## 宜忌\n\n${value.taboo.day.recommends ? `**宜**: ${value.taboo.day.recommends}\n\n` : ''}${value.taboo.day.avoids ? `**忌**: ${value.taboo.day.avoids}\n\n` : ''}## 运势\n\n**今日运势**: ${value.fortune.todayLuck}\n\n**事业**: ${value.fortune.career}\n\n**财运**: ${value.fortune.money}\n\n**感情**: ${value.fortune.love}\n\n---\n\n*今年已过 ${value.stats.percentsFormatted.year} | 本月已过 ${value.stats.percentsFormatted.month}*`,
  })
})

calendarRouter.openapi(moyuRoute, async (c) => {
  const { date } = c.req.valid('query')
  const data = buildMoyuCalendar(date)

  return respondJson(c, data, {
    text: (value) => {
      const lines = [
        '摸鱼办·打工人日历',
        `${value.date.gregorian} ${value.date.weekday}`,
        `农历 ${value.date.lunar.yearCN}年 ${value.date.lunar.monthCN}${value.date.lunar.dayCN}`,
        `${value.date.lunar.zodiac}年 ${value.date.lunar.yearGanZhi}`,
        '',
        `距离周末: ${value.countdown.toWeekEnd === 0 ? '今天就是周末' : `还要熬 ${value.countdown.toWeekEnd} 天`}`,
        `距离月底: ${value.countdown.toMonthEnd} 天`,
        `距离年底: ${value.countdown.toYearEnd} 天`,
      ]
      if (value.nextHoliday) {
        lines.push(
          `下一个假期: ${value.nextHoliday.name}（${value.nextHoliday.date}，${value.nextHoliday.until} 天后）`,
        )
      }
      lines.push('', value.moyuQuote)
      return lines.join('\n')
    },
    markdown: (value) =>
      `# 摸鱼办·打工人日历\n\n- **公历**: ${value.date.gregorian} ${value.date.weekday}\n- **农历**: ${value.date.lunar.yearCN}年 ${value.date.lunar.monthCN}${value.date.lunar.dayCN}\n- **干支**: ${value.date.lunar.zodiac}年 ${value.date.lunar.yearGanZhi}\n\n## 摸鱼进度\n\n| 维度 | 已过 | 总共 | 进度 |\n|------|------|------|------|\n| 本周 | ${value.progress.week.passed} 天 | ${value.progress.week.total} 天 | ${value.progress.week.percentage}% |\n| 本月 | ${value.progress.month.passed} 天 | ${value.progress.month.total} 天 | ${value.progress.month.percentage}% |\n| 本年 | ${value.progress.year.passed} 天 | ${value.progress.year.total} 天 | ${value.progress.year.percentage}% |\n\n${value.nextHoliday ? `## 下一个假期\n\n- **名称**: ${value.nextHoliday.name}\n- **日期**: ${value.nextHoliday.date}\n- **倒计时**: ${value.nextHoliday.until} 天\n- **时长**: ${value.nextHoliday.duration} 天\n\n` : ''}## 摸鱼格言\n\n> ${value.moyuQuote}`,
  })
})
