// The work area leaves room for the menu bar and Dock, even on a second screen.
function centered(space, compact = false) {
  const width = Math.min(space.width, compact ? 820 : Math.max(720, Math.round(space.width * .72)))
  const height = Math.min(space.height, compact ? 554 : Math.max(480, Math.round(space.height * .86)))
  return {
    x: space.x + Math.round((space.width - width) / 2),
    y: space.y + Math.round((space.height - height) / 2),
    width, height
  }
}

module.exports = {centered}
