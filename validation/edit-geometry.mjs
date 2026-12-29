export async function geometry(page) {
  const rows = []
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    rows.push(
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map((img) => img.decode()))
        return [...document.querySelectorAll('main,main h1,main a,main p,main img,main svg')].map(
          (el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            const { color, backgroundColor, fontFamily } = getComputedStyle(el)
            return [el.localName, x, y, width, height, color, backgroundColor, fontFamily, el.textContent]
          },
        )
      }),
    )
  }
  return rows
}
