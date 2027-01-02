import { pickImages } from './attachments'

export const pickEditorFiles: (files?: File[]) => ReturnType<typeof pickImages> = pickImages
