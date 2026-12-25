import fs from 'node:fs'

import { fetchText } from '../lib/fetch.ts'

const SOURCE_URL = 'https://api.github.com/repos/lydiahallie/javascript-questions/contents/zh-CN/README-zh_CN.md'
const OUTPUT_URL = new URL('../data/awesome-js.json', import.meta.url)

interface JavaScriptQuestion {
  id: number
  question: string
  code?: string
  options: string[]
  answer: string
  explanation: string
}

function parseQuestionBlock(id: number, content: string): JavaScriptQuestion | null {
  const [questionBlock = '', detailsBlock = ''] = content.split('<details>', 2)
  const lines = questionBlock.trim().split('\n')
  const question = lines[0]?.trim()
  if (!question) return null

  let code = ''
  const fenceStart = lines.findIndex((line) => line.startsWith('```'))
  if (fenceStart !== -1) {
    const fenceEnd = lines.findIndex((line, index) => index > fenceStart && line.trim() === '```')
    if (fenceEnd !== -1) {
      code = lines.slice(fenceStart + 1, fenceEnd).join('\n')
    }
  }

  const options = lines
    .map((line) => line.match(/^-\s+([A-Z]):\s+(.+)$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => `${match[1]}: ${match[2]}`)

  const detailsMatch = detailsBlock.match(
    /<summary><b>答案<\/b><\/summary>\s*<p>\s*#### 答案：([A-Z])\s*([\s\S]*?)\s*<\/p>\s*<\/details>/,
  )
  const answer = detailsMatch?.[1] ?? ''
  const explanation = detailsMatch?.[2]
    ? detailsMatch[2]
        .trim()
        .replace(/<[^>]*>/g, '')
        .replace(/\n\s*\n/g, '\n\n')
        .trim()
    : ''

  return {
    id,
    question,
    code: code || undefined,
    options,
    answer,
    explanation,
  }
}

function parseQuestions(markdown: string): JavaScriptQuestion[] {
  const blocks = markdown.split(/######\s+(?:<a\s+name=[^>]*><\/a>)?(\d+)\.\s*/)
  const questions: JavaScriptQuestion[] = []

  for (let index = 1; index < blocks.length; index += 2) {
    const id = Number.parseInt(blocks[index], 10)
    const content = blocks[index + 1]
    if (!content) continue

    const question = parseQuestionBlock(id, content)
    if (question) questions.push(question)
  }

  return questions
}

async function main() {
  const markdown = await fetchText(SOURCE_URL, { headers: { Accept: 'application/vnd.github.raw+json' } }, 30_000)
  const questions = parseQuestions(markdown)
  await fs.promises.writeFile(OUTPUT_URL, `${JSON.stringify(questions, null, 2)}\n`)
  console.log(`已更新 ${questions.length} 道题目到 ${OUTPUT_URL.pathname}`)
}

main().catch((error) => {
  console.error('更新失败:', error)
  process.exit(1)
})
