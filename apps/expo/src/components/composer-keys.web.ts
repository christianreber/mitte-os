/** Tablets with a mouse or a trackpad count as desktops. */
export const enterSends = () => !matchMedia('(hover: none) and (pointer: coarse)').matches
