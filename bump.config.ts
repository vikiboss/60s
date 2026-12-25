import fs from 'node:fs'
import { defineConfig } from 'bumpp'

import { dayjs, TZ_SHANGHAI } from './src/v3/lib/time.ts'

export default defineConfig({
  execute() {
    const file = './package.json'
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'))
    pkg.updateTime = dayjs().tz(TZ_SHANGHAI).format('YYYY/MM/DD HH:mm:ss')
    fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`)
  },
})
