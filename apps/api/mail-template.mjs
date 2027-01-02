import { previewSource } from './wordmark.mjs'

// All mails remain readable even with images blocked. Styling directly on the element
// for mail programs that remove the style in the message head.
export const secure=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

// The target contains neither a recipient ID nor an access code.
export function footer(origin,notice,label='Benachrichtigungen verwalten') {
  const target=new URL(origin).origin+'/os/konto/benachrichtigungen'
  return {
    text:notice+(label?'\n'+label+' → '+target:''),
    html:secure(notice)+(label?`<br><a href="${secure(target)}" style="color:#57534d;text-decoration:underline;text-underline-offset:3px;line-height:24px">${secure(label)}</a>`:'')
  }
}

export function portrait(name,cid) {
  if (cid) return `<img src="cid:${secure(cid)}" alt="" width="44" height="44" style="border-radius:50%;display:block">`
  const initials=name.split(/\s+/).slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()
  return `<div style="width:44px;background:#efe6d5;text-align:center;border-radius:50%;font:bold 14px/44px Arial;color:#574b3e">${secure(initials)}</div>`
}

export function button({ziel: target,label}) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td bgcolor="#b12d1a" style="border-radius:28px"><a class="aktion" href="${secure(target)}" style="display:inline-block;padding:13px 22px;font:bold 16px/22px Arial,sans-serif;text-decoration:none;color:#ffffff">${secure(label)} &nbsp;→</a></td>
  </tr></table>`
}

function codeField(code) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td align="center" bgcolor="#f8f5ee" style="border-radius:14px;border:1px solid #e6e1d8;padding:18px 0 18px 8px;font:bold 34px/42px Arial,sans-serif;letter-spacing:8px;color:#1b1a18;white-space:nowrap">${secure(code)}</td>
  </tr></table>`
}

function mailHeader(context,textLogo) {
  const [width,height]=context?[104,24]:[130,30]
  const logo=textLogo?'<strong style="font:bold 20px/24px Arial,sans-serif;color:#1b1a18">MITTE.</strong>'
    :`<img src="${previewSource}" width="${width}" height="${height}" alt="MITTE." style="display:block;font:bold 20px/24px Arial,sans-serif;color:#1b1a18">`
  if (!context) return logo
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td width="${width}" valign="middle">${logo}</td>
    <td align="right" valign="middle" class="kontext" style="font:14px/21px Arial,sans-serif;color:#6b655c;padding-left:14px;overflow-wrap:anywhere;word-break:break-word">${context}</td>
  </tr></table>`
}

export function mailTemplate({titel: title,rubrik: category,ueberschrift: heading,einleitung: introduction,absaetze: paragraphs=[],aktion: action,zusatz: extra,code,hinweis: notice,bild: image,ende: end,textlogo: textLogo}) {
  const content=`
          <h1 style="margin:22px 0 14px;font-size:38px;letter-spacing:-1.6px;line-height:43px;overflow-wrap:break-word">${secure(heading)}</h1>
          <p style="margin:0 0 ${paragraphs.length?16:24}px">${secure(introduction)}</p>
          ${paragraphs.map((paragraph,i)=>`<p style="margin:0 0 ${i===paragraphs.length-1?24:14}px;color:#403d39">${secure(paragraph)}</p>`).join('')}
          ${action?button(action):codeField(code)}
          ${extra?`<p style="margin:16px 0 0"><a href="${secure(extra.ziel)}" style="color:#16754c">${secure(extra.label)} →</a></p>`:''}
          ${notice?`<p style="margin:12px 0 0;color:#6b655c;font-size:13px;line-height:19px">${secure(notice)}</p>`:''}
          ${image?`<img width="518" src="${secure(image.quelle)}" alt="${secure(image.text)}" style="display:block;margin-top:26px;width:100%;max-width:518px;height:auto;border-radius:12px;border:1px solid #e8e3da">`:''}
          <p style="margin:21px 0 0;text-align:center;font-size:15px;letter-spacing:-.3px;font-weight:bold">Mitdenken. Mitreden. Mitgestalten.</p>`
  return frame({titel: title,vorschau:introduction,kurz:!!code,textlogo: textLogo,kontext:secure(category),inhalt: content,ende: end})
}

export function frame({titel: title,vorschau: preview,kurz: short,kontext: context,inhalt: content,ende: end,textlogo: textLogo}) {
  return `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${secure(title)}</title>
  <style>
    @media (max-width:560px) {
      .rand{padding:12px 8px!important}
      .brief{padding:22px 20px 24px!important}
      .kontext{font-size:13px!important}
      .brief .titel{font-size:25px!important;line-height:29px!important}
      .aktion{padding:12px 18px!important;font-size:15px!important}
      h1{font-size:30px!important;line-height:34px!important}
    }
    @media (max-width:360px) {
      h1{font-size:26px!important;line-height:30px!important}
      .brief{padding:18px 15px 20px!important}
      .aktion{font-size:14px!important}
    }
  </style>
</head>
<body style="margin:0;background:#f3f0e9">
  <div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all">${secure(preview)}${short?'&zwnj;&nbsp;'.repeat(80):''}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f0e9">
    <tr><td class="rand" align="center" style="padding:32px 12px">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fffefa;border:1px solid #e6e1d8;border-radius:20px">
        <tr><td class="brief" style="padding:28px 40px 32px;font-family:Arial,Helvetica,sans-serif;color:#1b1a18;font-size:16px;line-height:25px">
          ${mailHeader(context,textLogo)}
          ${content}
        </td></tr>
      </table>
      <p style="max-width:500px;margin:18px auto 0;color:#6b655c;font:12px/18px Arial,sans-serif">${end.html}</p>
    </td></tr>
  </table>
</body></html>`
}
