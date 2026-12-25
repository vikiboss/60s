export const config = {
  host: process.env.HOST || '0.0.0.0',
  port: process.env.PORT ? +process.env.PORT : 4399,
  group: '595941841',
  groupLink: 'https://qm.qq.com/q/RpJXzgfAMG',
  author: 'Viki <hi@viki.moe>',
  github: 'https://github.com/vikiboss/60s',
  skill: '/skill.md',
  skillRaw: 'https://raw.githubusercontent.com/vikiboss/60s/main/skills/60s/SKILL.md',
  docs: 'https://60s-api.apifox.cn/',
  debug: !!process.env.DEBUG,
  overseas_first: !!process.env.OVERSEAS_FIRST,
  encodingParamName: process.env.ENCODING_PARAM_NAME || 'encoding',
}

export const COMMON_MSG = `获取成功。开源地址 ${config.github}，反馈群 ${config.group}。`
