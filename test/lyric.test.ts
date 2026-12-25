import { describe, expect, it } from 'vitest'

import { isInfoLine, parseLyric } from '../src/v3/services/lyric.ts'

const RAW_LYRIC = `[ti:测试歌曲 (原版)]
[ar:测试歌手]
[al:测试专辑]
[00:00.00]测试歌曲 - 测试歌手
[00:01.20]词：张三
[00:02.30]曲：李四
[00:05.50]第二句歌词
[00:03.00][00:04.00]第一句歌词
[00:06.123]第三句歌词
[00:06.50]
[00:07.00]编曲：王五
[00:08.00]（未经著作人许可，不得翻唱、翻录或使用）
[00:09.00]不得真假 不做挣扎 不惧笑话`

describe('lyric parsing', () => {
  it('keeps title and credits when clean is false', () => {
    const lyrics = parseLyric(RAW_LYRIC, false, '测试歌曲 (原版)')

    expect(lyrics.map((line) => line.text)).toEqual([
      '测试歌曲 - 测试歌手',
      '词：张三',
      '曲：李四',
      '第一句歌词',
      '第一句歌词',
      '第二句歌词',
      '第三句歌词',
      '编曲：王五',
      '（未经著作人许可，不得翻唱、翻录或使用）',
      '不得真假 不做挣扎 不惧笑话',
    ])
  })

  it('removes credits, title and empty lines while sorting by timestamp', () => {
    const lyrics = parseLyric(RAW_LYRIC, true, '测试歌曲 (原版)')

    expect(lyrics).toEqual([
      { ms: 3000, text: '第一句歌词' },
      { ms: 4000, text: '第一句歌词' },
      { ms: 5500, text: '第二句歌词' },
      { ms: 6123, text: '第三句歌词' },
      { ms: 9000, text: '不得真假 不做挣扎 不惧笑话' },
    ])
  })

  it('removes title lines even when the metadata title has a different parenthetical', () => {
    const raw = `[ti:明天，你好 (《加油吧实习生》电视剧插曲)]
[00:00.00]明天，你好 - 牛奶咖啡 (Milk Coffee)
[00:05.91]词：王海涛
[00:23.65]看昨天的我们走远了`

    const lyrics = parseLyric(raw, true, '明天，你好 (《加油吧实习生》电视剧插曲)')

    expect(lyrics).toEqual([{ ms: 23650, text: '看昨天的我们走远了' }])
  })
})

describe('isInfoLine', () => {
  it.each([
    '词：方文山',
    '曲：周杰伦',
    '编曲：钟兴民',
    '合音：Ghost（王琳凯）',
    'Vocal edite：汝文博@SBMS Beijing',
    '混音/母带：周天澈@Studio 21A',
    '词版权管理方：北京梦织音传媒有限公司',
    '录音作品及MV版权：EAS MUSIC LTD',
    '箱琴：赵雷/喜子',
    '童声：朵朵/天天',
    '原曲：Let It Be - The Beatles',
    'OP：GHOST MUSIC',
    'SP：北京字跳网络技术有限公司',
    'Lyrics by：Glenn Frey',
    'Composed by：Glenn Frey',
    'Produced by：Jonas Blue',
    'Recording Engineer - Pdogg @ Dogg Bounce',
    'Electric Guitars：David Stewart',
    'Pads：David Stewart',
    'BASS：张岭',
    'Recorded at Capitol Studios',
    '（未经著作人许可，不得翻唱、翻录或使用）',
    '© 2026 Example',
    'All Rights Reserved',
    'https://example.com/credit',
    '此歌曲为纯音乐，请您欣赏',
  ])('recognizes credit line: %s', (text) => {
    expect(isInfoLine(text)).toBe(true)
  })

  it.each([
    '不得真假 不做挣扎 不惧笑话',
    '2002 年的第一场雪',
    '（斑驳的家徽擦拭了一夜）',
    'In a summer haze',
    'Bound by the surprise of our glory days',
    'On a dark desert highway',
    'From far away',
    'At a speed that',
    'Keep me by your side',
    'By by your side',
    'Live forever',
    'Music of the night',
    '我说：这是一句歌词',
    'She said: hello',
  ])('keeps lyric line: %s', (text) => {
    expect(isInfoLine(text)).toBe(false)
  })
})
