// 一条活动通话占一行。实战与回放都把字幕留在各自的 HUD 内，净屏时一并隐藏。
export function radioView(node) {
  let shown = []
  return function render(calls) {
    if (shown.length === calls.length && calls.every((call, i) => call.name === shown[i])) return
    shown = calls.map(call => call.name)
    node.hidden = !calls.length
    if (!calls.length) delete node.dataset.cue
    else node.dataset.cue = shown.at(-1)
    // 新呼叫按时间追加。只撤掉已经结束的行，保留其他行的动效。
    for (const [i, {name, country, label, text}] of calls.entries()) {
      while (node.children[i] && node.children[i].dataset.cue !== name) node.children[i].remove()
      if (node.children[i]) continue
      const line = document.createElement('div')
      line.className = 'radioLine'
      line.dataset.cue = name
      line.dataset.country = country
      const speaker = document.createElement('span')
      speaker.textContent = label
      line.append(speaker, text)
      node.append(line)
    }
    while (node.children.length > calls.length) node.lastElementChild.remove()
  }
}
