import { Form, Input } from 'antd'
import { Dispatch, FC, SetStateAction } from 'react'
import { isValidateWhiteSpace } from 'src/content/configuration/userManagement/groups/helpers/functions'
import { GLOB } from 'src/util/Glob'
import { isValidateLabel, normalizeExporterLabel } from '../helpers/ExporterFunctions'
import { InterfaceDataExport } from '../interfaces/interfacesForm'

interface Props {
  currentLabel: string
  dataSourceHistory: InterfaceDataExport[]
  setIsFormEdited: Dispatch<SetStateAction<boolean>>
}

const ExporterNameForm: FC<Props> = ({ currentLabel, dataSourceHistory, setIsFormEdited }) => {
  const { readonly } = GLOB.userInfo
  return (
    <Form.Item
      label='Name'
      name='label'
      rules={[
        {
          validator: (_, value: string) => {
            if (isValidateWhiteSpace(value)) {
              return Promise.reject(new Error("Please, no white spaces"))
            }
            const normalizedCurrentLabel: string = normalizeExporterLabel(currentLabel)
            const normalizedValue: string = normalizeExporterLabel(value)
            if (normalizedCurrentLabel === normalizedValue) {
              return Promise.resolve()
            }
            if (isValidateLabel(value, dataSourceHistory)) {
              return Promise.reject(new Error("Please provide a unique name for your Export"))
            }
            return Promise.resolve()
          },
        },
        GLOB.TitleCharactersValidatorRule,
        { required: true, message: "Please provide a unique name for your Export!" },
        { type: "string", min: 0, max: 39 },
      ]}
    >
      <Input
        placeholder='Name of Export'
        maxLength={70}
        allowClear
        disabled={readonly}
        onChange={() => {
          setIsFormEdited(true)
        }}
      />
    </Form.Item>
  )
}

export default ExporterNameForm
