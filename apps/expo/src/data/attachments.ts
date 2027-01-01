import { randomUUID } from 'expo-crypto'
import * as ImagePicker from 'expo-image-picker'

import { attachmentText, base64Size, imageFormats } from '@/domain/attachments'

import type { Upload } from './workspace'

export type PickedImage = Upload & { name: string; preview: string }
export type PickResult = { images: PickedImage[]; error?: string }

const maxBytes = 10 * 1024 * 1024

export async function pickImages(): Promise<PickResult> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], base64: true, quality: 0.85, allowsMultipleSelection: true, selectionLimit: 5,
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible
  })
  if (result.canceled) return { images: [] }
  const images: PickedImage[] = []
  let error: string | undefined
  for (const asset of result.assets) {
    const format = asset.mimeType ?? 'image/jpeg'
    if (!asset.base64 || !imageFormats.includes(format)) error = 'Bitte wähle ein Bild als PNG, JPEG, GIF, WebP oder AVIF.'
    else if (base64Size(asset.base64) > maxBytes) error = 'Ein Bild darf höchstens 10 MB groß sein.'
    else {
      images.push({
        id: randomUUID().replaceAll('-', '').slice(0, 16), format, inhalt: asset.base64,
        // Brackets would end the Markdown reference early.
        name: (asset.fileName ?? 'Bild').replace(/[[\]\n]/g, ' ').trim() || 'Bild',
        preview: `data:${format};base64,${asset.base64}`
      })
    }
  }
  return { images, error }
}

export const withAttachments = (text: string, images: PickedImage[]) =>
  [text.trim(), ...images.map(attachmentText)].filter(Boolean).join('\n\n')

export const toUploads = (images: PickedImage[]): Upload[] => images.map(({ id, format, inhalt: content }) => ({ id, format, inhalt: content }))
