import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { isoCBOR } from '@simplewebauthn/server/helpers'

const b64=value=>Buffer.from(value).toString('base64url')
const sha=value=>createHash('sha256').update(value).digest()

// A device in software. Every value can be tampered with to test the check in the service.
export function passkeyDevice(origin='https://mitte.de') {
  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'})
  const {x,y}=publicKey.export({format:'jwk'})
  const id=randomBytes(32)
  let counter=0,account
  const details=(kind,challenge,w)=>Buffer.from(JSON.stringify({type:w.art??kind,challenge,origin:w.ursprung??origin,crossOrigin:false}))
  function deviceData(domain,w,attachment=Buffer.alloc(0)) {
    const number=Buffer.alloc(4)
    number.writeUInt32BE(w.zaehler??++counter)
    const features=1|(w.ohnePruefung?0:4)|(attachment.length?64:0)
    return Buffer.concat([sha(w.domain??domain),Buffer.from([features]),number,attachment])
  }
  const shell=response=>({id:b64(id),rawId:b64(id),type:'public-key',clientExtensionResults:{},response})
  return {
    id:b64(id),
    einrichten(o,w={}) {
      account=o.user.id
      const key=isoCBOR.encode(new Map([[1,2],[3,-7],[-1,1],
        [-2,new Uint8Array(Buffer.from(x,'base64url'))],[-3,new Uint8Array(Buffer.from(y,'base64url'))]]))
      const length=Buffer.alloc(2)
      length.writeUInt16BE(id.length)
      const data=deviceData(o.rp.id,w,Buffer.concat([Buffer.alloc(16),length,id,key]))
      const proof=isoCBOR.encode(new Map([['fmt',w.format??'none'],['attStmt',new Map()],['authData',new Uint8Array(data)]]))
      return shell({clientDataJSON:b64(details('webauthn.create',w.challenge??o.challenge,w)),
        attestationObject:b64(proof),transports:['internal']})
    },
    verwenden(o,w={}) {
      const data=deviceData(o.rpId,w),client=details('webauthn.get',w.challenge??o.challenge,w)
      const signature=sign('sha256',Buffer.concat([data,sha(client)]),w.schluessel??privateKey)
      return shell({clientDataJSON:b64(client),authenticatorData:b64(data),signature:b64(signature),
        ...(w.konto===null?{}:{userHandle:w.konto??account})})
    }
  }
}
