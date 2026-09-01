import { Tag } from '@dto/tag.dto'

export const isValidateTagLabel = (value: string, state: Tag[]): boolean =>
  state.some((element) => element.label === value)

export const truncateForConfirm = (text: string, maxLength = 10): string => {
  if (!text) return ''
  return text.length > maxLength
    ? ` ${text.slice(0, 3)}...${text.slice(text.length - 6)}`
    : ` ${text}`
}

export const isValidTitleTag = () => {
  const regex = /^[a-zA-Z0-9_&@,.À-ÖØ-öø-ÿěščřžýáíéúůňďťĚŠČŘŽÝÁÍÉÚŮŇĎŤа-яА-ЯІі\s-]+$/

  return {
    validator: function (_, value: string) {
      if (regex.test(value)) {
        return Promise.resolve()
      }
      return Promise.reject(new Error('Valid characters: alphanumeric with diacritic _ & @ , . -'))
    },
  }
}
