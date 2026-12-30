import { boundary, placementLimits, slideMs, slotMs } from './sponsor-schedule.ts'

export const sponsorSection = `
      <section class="sponsors muted">
        <a href="mailto:hi@viki.moe?subject=支持%2060s%20运营">支持 60s 运营 ↗</a>
        <h2>赞助名单</h2>
        <p>赞助将用于 60s 公益 API 的基础设施、日常维护和持续开发。</p>
        <ul class="link-list" id="sponsor-list"></ul>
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
          let transition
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
            if (reducedMotion.matches) finishSlide()
            if (transition || entries.length < 2 || !visible || document.hidden || reducedMotion.matches ||
                root.matches(':hover, :focus-within')) return
            started = performance.now()
            timer = setTimeout(() => show((index + 1) % entries.length), remaining)
          }
          function finishSlide() {
            if (!transition) return
            const { outgoing, exit, enter } = transition
            enter.onfinish = null
            exit.cancel()
            enter.cancel()
            outgoing.hidden = true
            outgoing.inert = false
            transition = undefined
          }
          function show(next, animate = true) {
            if (animate && next === index) return
            pause()
            finishSlide()
            const previous = index
            index = next
            remaining = slotMs
            entries.forEach(({ link }, i) => {
              link.hidden = i !== index
              dots.children[i].setAttribute('aria-current', String(i === index))
            })
            if (animate && !reducedMotion.matches) {
              const outgoing = entries[previous].link
              const incoming = entries[index].link
              outgoing.inert = true
              outgoing.hidden = false
              const options = { duration: ${slideMs}, easing: 'ease-out', fill: 'both' }
              const exit = outgoing.animate({ transform: ['translateX(0)', 'translateX(-100%)'] }, options)
              const enter = incoming.animate({ transform: ['translateX(100%)', 'translateX(0)'] }, options)
              transition = { outgoing, exit, enter }
              enter.onfinish = () => {
                finishSlide()
                sync()
              }
            }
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
            finishSlide()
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
            if (entries.length) show(0, false)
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
            const rows = [...groups.pinned, ...groups.banner, ...groups.text].map(item => item.row).filter(Boolean)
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
          const source = new URL('https://sponsor.viki.moe/60s/sponsors.json')
          const data = await fetchSponsors(source)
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
            let row
            if (type === 'text' || item.isPlaceholder !== true) {
              row = document.createElement('li')
              const footerLink = type === 'text' ? link : link.cloneNode()
              footerLink.textContent = name
              row.append(footerLink)
            }
            if (type === 'text') {
              items.push({ id, type, start, end, row })
              continue
            }
            const src = safeUrl(item.image, source)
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
