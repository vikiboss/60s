import { boundary, placementLimits, slotMs } from './sponsor-schedule.ts'

const sponsorsUrl = process.env.SPONSORS_URL || 'https://sponsor.viki.moe/60s/sponsors.json'

// SPONSORS_DEMO=1 pnpm dev
const showDemo = process.env.DEV === '1' && process.env.SPONSORS_DEMO === '1'

function buildDemo() {
  const period = { start: '2026-01-01T00:00:00+08:00', end: '2030-01-01T00:00:00+08:00' }
  const sponsors = [
    {
      id: 'island',
      type: 'pinned',
      name: '小岛云 · 给独立开发者的云空间',
      colors: ['#eef5fb', '#355878', '#bed9e9', '#f3cd86'],
    },
    {
      id: 'morning',
      type: 'banner',
      name: '晨间简报 · 每天一封开源精选',
      colors: ['#fcf5eb', '#835537', '#f4d7b7', '#e9a46a'],
    },
    {
      id: 'notes',
      type: 'banner',
      name: '松间笔记 · 留下阅读时的灵感',
      colors: ['#eef6f1', '#365f51', '#bcdcca', '#9bc6ac'],
    },
    { id: 'paper', type: 'text', name: '纸上周刊' },
    { id: 'open', type: 'text', name: '开源小站' },
    { id: 'tea', type: 'text', name: '一杯茶工作室' },
  ].map(({ colors, ...item }) => ({
    ...item,
    ...period,
    url: `https://example.com/${item.id}`,
    image: colors ? 'data:image/svg+xml,' + encodeURIComponent(demoBanner(item.name, colors)) : undefined,
  }))
  return { version: 1, sponsors }
}

function demoBanner(title: string, [bg, ink, hill, sun]: string[]) {
  const [name, tagline] = title.split(' · ')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="200" viewBox="0 0 600 100">
    <rect width="600" height="100" fill="${bg}"/>
    <circle cx="453" cy="42" r="23" fill="${sun}"/>
    <path fill="#fff" opacity=".9" d="M338 38a10 10 0 0 1 11-10 16 16 0 0 1 30 2 9 9 0 0 1 10 8Z"/>
    <path fill="${hill}" d="M232 100Q319 78 363 56T469 61T600 41V100Z"/>
    <path fill="${ink}" opacity=".15" d="M310 100Q410 94 465 64T600 74V100Z"/>
    <path fill="${ink}" opacity=".16" d="M425 100Q495 65 545 74T600 70V100Z"/>
    <g font-family="system-ui,sans-serif" fill="${ink}">
      <text x="24" y="43" font-size="24" font-weight="600">${name}</text>
      <text x="24" y="74" font-size="18">${tagline}</text>
    </g>
  </svg>`
}

export const sponsorSection = `
      <section class="sponsors muted">
        <a href="mailto:hi@viki.moe?subject=支持%2060s%20运营">支持 60s 运营 ↗</a>
        <h2>赞助名单</h2>
        <p>赞助将用于 60s 公益 API 的基础设施、日常维护和持续开发。</p>
        <ul class="link-list" id="sponsor-list" ${showDemo ? `data-demo="${encodeURIComponent(JSON.stringify(buildDemo()))}"` : `data-source="${encodeURIComponent(sponsorsUrl)}"`}></ul>
        <p id="sponsor-status" role="status" hidden>暂无赞助</p>
      </section>
      <script type="module">
        const list = document.querySelector('#sponsor-list')
        const status = document.querySelector('#sponsor-status')
        const pinned = document.querySelector('#sponsor-pinned')
        const banner = document.querySelector('#sponsor-banner')
        function safeUrl(value, source) {
          if (typeof value !== 'string' || !value.trim()) return
          let url
          try { url = new URL(value, source) } catch { return }
          if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === location.origin)) return url.href
        }
        const slotMs = ${slotMs}
        const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

        const boundary = ${boundary.toString()}

        function shuffle(items) {
          for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            ;[items[i], items[j]] = [items[j], items[i]]
          }
          return items
        }

        function createPlacement(root) {
          let candidates = []
          let entries = []
          let index = 0
          let remaining = slotMs
          let started
          let timer
          let visible = false
          const dots = document.createElement('div')
          dots.className = 'banner-dots'

          function pause() {
            if (started === undefined) return
            clearTimeout(timer)
            remaining = Math.max(0, remaining - (performance.now() - started))
            started = undefined
          }
          function sync() {
            pause()
            if (entries.length < 2 || !visible || document.hidden || reducedMotion.matches ||
                root.matches(':hover, :focus-within')) return
            started = performance.now()
            timer = setTimeout(() => show((index + 1) % entries.length), remaining)
          }
          function show(next) {
            pause()
            index = next
            remaining = slotMs
            entries.forEach(({ link }, i) => {
              link.hidden = i !== index
              dots.children[i].setAttribute('aria-current', String(i === index))
            })
            sync()
          }
          const observer = new IntersectionObserver(records => {
            visible = records[records.length - 1].intersectionRatio >= 0.5
            sync()
          }, { threshold: 0.5 })
          observer.observe(root)
          document.addEventListener('visibilitychange', sync)
          reducedMotion.addEventListener('change', sync)
          for (const event of ['mouseenter', 'mouseleave', 'focusin', 'focusout']) {
            root.addEventListener(event, () => queueMicrotask(sync), true)
          }

          return active => {
            if (active.length === candidates.length && active.every((item, i) => item === candidates[i])) return
            candidates = active
            pause()
            entries = shuffle([...active]).slice(0, ${placementLimits.banner})
            dots.replaceChildren()
            root.replaceChildren()
            entries.forEach(({ link, name }, i) => {
              const dot = document.createElement('button')
              dot.type = 'button'
              dot.setAttribute('aria-label', '查看赞助 · ' + name)
              dot.onclick = () => show(i)
              dots.append(dot)
              root.append(link)
              const image = link.querySelector('img')
              if (image && !image.src) image.src = image.dataset.src
            })
            if (entries.length > 1) root.append(dots)
            if (entries.length) show(0)
          }
        }

        function schedule(items) {
          const updateBanner = createPlacement(banner)
          let timer
          function refresh() {
            clearTimeout(timer)
            const now = Date.now()
            let next = Infinity
            const groups = { pinned: [], banner: [], text: [] }
            const seen = new Set()
            for (const item of items) {
              if (now >= item.end) continue
              if (now < item.start) {
                next = Math.min(next, item.start)
                continue
              }
              next = Math.min(next, item.end)
              const key = item.type + ':' + item.id
              if (seen.has(key)) continue
              seen.add(key)
              groups[item.type].push(item)
            }
            const top = groups.pinned[0]?.link ?? null
            if (top !== pinned.firstElementChild) {
              pinned.replaceChildren()
              if (top) {
                pinned.append(top)
                const image = top.querySelector('img')
                image.src = image.dataset.src
              }
            }
            updateBanner(groups.banner)
            const rows = [...groups.pinned, ...groups.banner, ...groups.text].map(item => item.row)
            if (rows.length !== list.childElementCount || rows.some((row, i) => row !== list.children[i])) {
              list.replaceChildren(...rows)
            }
            status.hidden = rows.length > 0
            if (Number.isFinite(next)) timer = setTimeout(refresh, Math.min(next - now, 2147483647))
          }
          document.addEventListener('visibilitychange', refresh)
          window.addEventListener('pageshow', refresh)
          refresh()
        }
        async function fetchSponsors(source) {
          const response = await fetch(source, {
            cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000)
          })
          if (!response.ok) throw new Error('Sponsor request failed: HTTP ' + response.status)
          return response.json()
        }
        async function loadSponsors() {
          const { demo, source: encodedSource } = list.dataset
          const source = new URL(decodeURIComponent(encodedSource || ''), location.href)
          const data = demo ? JSON.parse(decodeURIComponent(demo)) : await fetchSponsors(source)
          if (data.version !== 1 || !Array.isArray(data.sponsors)) throw new Error('Invalid sponsor list')
          const items = []
          for (const item of data.sponsors) {
            if (!item || typeof item.name !== 'string' || !item.name.trim()) continue
            const { name, type } = item
            if (!['pinned', 'banner', 'text'].includes(type)) continue
            const start = boundary(item.start)
            const end = boundary(item.end, true)
            const href = safeUrl(item.url, source)
            if (!href || !(start < end)) continue
            const id = typeof item.id === 'string' && item.id.trim() || href
            const link = document.createElement('a')
            link.href = href
            link.target = '_blank'
            link.rel = 'sponsored noopener noreferrer'
            const row = document.createElement('li')
            const footerLink = type === 'text' ? link : link.cloneNode()
            footerLink.textContent = name
            row.append(footerLink)
            if (type === 'text') {
              items.push({ id, type, start, end, row })
              continue
            }
            const src = demo ? item.image : safeUrl(item.image, source)
            if (!src) continue
            const image = document.createElement('img')
            image.alt = item.name
            image.referrerPolicy = 'no-referrer'
            const fallback = document.createElement('span')
            fallback.className = 'banner-fallback'
            fallback.textContent = name
            image.hidden = true
            image.onload = () => {
              fallback.remove()
              image.hidden = false
            }
            image.dataset.src = src
            const badge = document.createElement('span')
            badge.className = 'sponsor-badge'
            badge.textContent = '赞助'
            link.append(fallback, image, badge)
            items.push({ id, type, start, end, name, link, row })
          }
          schedule(items)
        }
        loadSponsors().catch((error) => {
          console.warn('赞助名单加载失败', error)
          status.textContent = '赞助名单暂时无法加载'
          status.hidden = list.childElementCount > 0
        })
      </script>`
