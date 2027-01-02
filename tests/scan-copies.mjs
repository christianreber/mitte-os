import { job } from '../apps/staging/virus-scan.mjs'
import { examplePdf } from './pdf.mjs'

// Harmless preview with two colors. Only this one byte sequence
// simulates a detection. Renaming a file does not affect the result.
export const approval=examplePdf()
export const rejection=Buffer.from(approval.toString().replace('0.1 0.4 0.2','0.9 0.2 0.1'))

export function localCheck() {
  const copies=new Map()
  return job({
    async send(command) {
      const {Key,Body,ChecksumSHA256}=command.input
      switch (command.constructor.name) {
        case 'PutObjectCommand':
          copies.set(Key,{fund:Body.equals(rejection),bereit:Date.now()+850})
          return {ChecksumSHA256}
        case 'GetObjectTaggingCommand': {
          const copy=copies.get(Key)
          if (Date.now()<copy.bereit) return {TagSet:[]}
          return {TagSet:[{Key:'GuardDutyMalwareScanStatus',Value:copy.fund?'THREATS_FOUND':'NO_THREATS_FOUND'}]}
        }
        case 'DeleteObjectCommand':
          copies.delete(Key)
          return {}
        default: throw new Error('Unbekannter Prüfschritt')
      }
    }
  },{Bucket:'lokale-pruefung'})
}
