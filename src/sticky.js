// Publishes an element's height as a CSS variable on <html>, so whatever sticks under
// it knows where to stop (0v69, TEAM.md 'Headers stay put'). Ref callbacks, made once
// at module level so React doesn't detach and reattach them every render.
function stickyHeight(name) {
  let ro
  return (el) => {
    ro?.disconnect()
    const root = document.documentElement.style
    if (!el) return root.setProperty(name, '0px')
    const set = () => root.setProperty(name, `${el.offsetHeight}px`)
    set()
    ro = new ResizeObserver(set)
    ro.observe(el, { box: 'border-box' })
  }
}

export const headRef = stickyHeight('--head-h')
export const titleRef = stickyHeight('--title-h')
export const filterRef = stickyHeight('--filter-h')
