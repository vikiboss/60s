import _dayjs from 'dayjs'
import timezone from 'dayjs/plugin/timezone.js'
import utc from 'dayjs/plugin/utc.js'

_dayjs.extend(utc)
_dayjs.extend(timezone)

export const dayjs = _dayjs
export const TZ_SHANGHAI = 'Asia/Shanghai'
export const DATETIME_FORMAT = 'YYYY-MM-DD HH:mm:ss'
