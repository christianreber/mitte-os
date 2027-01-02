import { useFonts } from 'expo-font'

// Static instances of the shared OFL-licensed Geist face, see assets/geist-license.txt.
const files = {
  MitteGeist430: require('../../assets/geist-430.ttf'),
  MitteGeist525: require('../../assets/geist-525.ttf'),
  MitteGeist615: require('../../assets/geist-615.ttf')
}

export function useMorningFonts() {
  const [loaded, error] = useFonts(files)
  return loaded || !!error
}
