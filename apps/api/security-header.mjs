// Only the images in emails and public link previews may be embedded by other sites.
const previewImages=new Set(['/medien/favicon.png','/medien/mitte-os.png','/medien/mitte.png','/bibliothek/begegnung.webp'])
const rules="default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; img-src 'self' data: blob:; media-src 'self' blob:"

export function securityHeader(reply,path,https=false) {
  if (https) reply.setHeader('Strict-Transport-Security','max-age=31536000')
  reply.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=()')
  reply.setHeader('Cross-Origin-Opener-Policy','same-origin')
  reply.setHeader('Cross-Origin-Resource-Policy',previewImages.has(path)?'cross-origin':'same-origin')
  reply.setHeader('X-Frame-Options','DENY')
  reply.setHeader('X-Content-Type-Options','nosniff')
  reply.setHeader('Referrer-Policy','same-origin')
  if (['/','/index.html','/updates/','/updates/index.html'].includes(path)) videoPage(reply,path==='/')
  else reply.setHeader('Content-Security-Policy',rules+"; style-src 'self'")
}

// The workspace can open the changelog from any subpage without reloading.
export function videoPage(reply,homePage=false) {
  const script=homePage?"; script-src 'self' 'sha256-BGG1u/6QeCwnMxXU3GnThZw4jYPEPvUC4mUNAyWRTR0='":''
  reply.setHeader('Content-Security-Policy',rules+"; style-src 'self'; frame-src https://www.youtube-nocookie.com/embed/"+script)
}

// Only the unmodified HTML mail needs inline styles. Scripts stay blocked there.
export function mailPreview(reply) {
  reply.setHeader('Content-Security-Policy',rules+"; style-src 'self' 'unsafe-inline'; script-src 'none'")
}
