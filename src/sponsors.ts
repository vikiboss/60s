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
        <h2>其他赞助</h2>
        <p>赞助将用于支付 60s 公益 API 的服务器和流量费用。</p>
        <ul class="link-list" id="sponsor-list" ${showDemo ? `data-demo="${encodeURIComponent(JSON.stringify(buildDemo()))}"` : `data-source="${encodeURIComponent(sponsorsUrl)}"`}></ul>
        <p id="sponsor-status" role="status" hidden>暂无其他赞助</p>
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
        function rotate(slides) {
          let index = 0
          const dots = document.createElement('div')
          dots.className = 'banner-dots'
          const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
          function show(next) {
            slides[index].hidden = true
            dots.children[index].removeAttribute('aria-current')
            index = next
            slides[index].hidden = false
            dots.children[index].setAttribute('aria-current', 'true')
          }
          slides.forEach((_, i) => {
            const dot = document.createElement('button')
            dot.type = 'button'
            dot.setAttribute('aria-label', '切换到第 ' + (i + 1) + ' 张赞助横幅')
            dot.onclick = () => {
              show(i)
              clearInterval(timer)
              timer = setInterval(advance, 3000)
            }
            dots.append(dot)
          })
          banner.append(dots)
          show(0)
          function advance() {
            if (reducedMotion.matches || document.hidden || banner.matches(':hover') || banner.querySelector('a:focus, button:focus-visible')) return
            show((index + 1) % slides.length)
          }
          let timer = setInterval(advance, 3000)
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
          const now = Date.now()
          const slides = []
          for (const item of data.sponsors) {
            if (!item || typeof item.name !== 'string' || !item.name.trim()) continue
            if (!(Date.parse(item.start) <= now && now < Date.parse(item.end))) continue
            const href = safeUrl(item.url, source)
            if (!href) continue
            const link = document.createElement('a')
            link.href = href
            link.target = '_blank'
            link.rel = 'sponsored noopener noreferrer'
            if (item.type === 'text') {
              const row = document.createElement('li')
              link.textContent = item.name
              row.append(link)
              list.append(row)
              continue
            }
            if (item.type !== 'banner' && item.type !== 'pinned') continue
            if (item.type === 'pinned' && pinned.childElementCount) continue
            const src = demo ? item.image : safeUrl(item.image, source)
            if (!src) continue
            const image = document.createElement('img')
            image.alt = item.name
            image.referrerPolicy = 'no-referrer'
            image.onerror = () => {
              const fallback = document.createElement('span')
              fallback.className = 'banner-fallback'
              fallback.textContent = item.name
              image.replaceWith(fallback)
            }
            image.src = src
            const badge = document.createElement('span')
            badge.className = 'sponsor-badge'
            badge.textContent = '赞助'
            link.append(image, badge)
            if (item.type === 'pinned') {
              pinned.append(link)
            } else {
              link.hidden = slides.length > 0
              slides.push(link)
              banner.append(link)
            }
          }
          status.hidden = list.childElementCount > 0
          if (slides.length > 1) rotate(slides)
        }
        loadSponsors().catch((error) => {
          console.warn('赞助名单加载失败', error)
          status.textContent = '赞助名单暂时无法加载'
          status.hidden = list.childElementCount > 0
        })
      </script>`
